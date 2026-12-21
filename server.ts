import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL_NAME = 'gemini-4-hydrogen';
const FAST_MODEL_NAME = 'gemini-3.5-flash-lite';
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expectedBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

function issueSessionToken(payload: { uid: string; email: string; role: string }): string {
  const data = Buffer.from(
    JSON.stringify({
      uid: payload.uid,
      email: payload.email,
      role: payload.role,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySessionToken(token: string): { uid: string; email: string; role: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return { uid: parsed.uid, email: String(parsed.email || ''), role: String(parsed.role || '') };
  } catch {
    return null;
  }
}

function requireAuthSession(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Valid signed session is required.' });
    return;
  }
  next();
}

let cachedGemini: { apiKey: string; client: GoogleGenAI } | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  if (cachedGemini && cachedGemini.apiKey === apiKey) {
    return cachedGemini.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedGemini = { apiKey, client };
  return client;
}

function safeString(val: unknown, maxLen = 4000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

interface KBContextItem {
  id: string;
  title: string;
  category: string;
  department: string;
  content: string;
  procedureSteps: string[];
  keywords: string[];
}

function sanitizeKBArticles(raw: unknown): KBContextItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((item) => ({
    id: safeString((item as Record<string, unknown>)?.id, 128),
    title: safeString((item as Record<string, unknown>)?.title, 200),
    category: safeString((item as Record<string, unknown>)?.category, 100),
    department: safeString((item as Record<string, unknown>)?.department, 40),
    content: safeString((item as Record<string, unknown>)?.content, 1200),
    procedureSteps: Array.isArray((item as Record<string, unknown>)?.procedureSteps)
      ? ((item as Record<string, unknown>).procedureSteps as unknown[])
          .slice(0, 8)
          .map((s) => safeString(s, 220))
          .filter(Boolean)
      : [],
    keywords: Array.isArray((item as Record<string, unknown>)?.keywords)
      ? ((item as Record<string, unknown>).keywords as unknown[])
          .slice(0, 10)
          .map((k) => safeString(k, 60))
          .filter(Boolean)
      : [],
  })).filter((a) => a.id && a.title);
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'how', 'what', 'when', 'where', 'why', 'who',
  'can', 'could', 'should', 'would', 'does', 'did', 'are', 'was', 'were',
  'this', 'that', 'these', 'those', 'from', 'into', 'about', 'have', 'has',
  'you', 'your', 'our', 'not', 'but', 'please', 'help', 'need', 'get',
]);

function tokenizeQuery(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  return Array.from(new Set(words));
}

function selectTopKBArticles(query: string, articles: KBContextItem[], maxCount = 5): KBContextItem[] {
  if (articles.length <= maxCount) return articles;
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return articles.slice(0, maxCount);

  const normalizedQuery = query.toLowerCase();
  const scored = articles.map((article, index) => {
    const titleLower = article.title.toLowerCase();
    const keywordsLower = article.keywords.join(' ').toLowerCase();
    const catLower = `${article.category} ${article.department}`.toLowerCase();
    const bodyLower = `${article.content} ${article.procedureSteps.join(' ')}`.toLowerCase();

    let score = 0;
    if (titleLower.includes(normalizedQuery)) score += 30;
    for (const token of tokens) {
      if (titleLower.includes(token)) score += 10;
      if (keywordsLower.includes(token)) score += 8;
      if (catLower.includes(token)) score += 5;
      if (bodyLower.includes(token)) score += 2;
    }
    return { article, score, index };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
  const top = scored.filter((s) => s.score > 0).slice(0, maxCount).map((s) => s.article);
  return top.length > 0 ? top : articles.slice(0, Math.min(3, maxCount));
}

function inferDepartmentFromText(text: string): 'IT' | 'HR' | 'Administration' {
  const lower = text.toLowerCase();
  if (/(pto|leave|payroll|salary|benefits|onboarding|offboarding|hr|holiday|insurance|parental)/.test(lower)) {
    return 'HR';
  }
  if (/(badge|office|desk|parking|facility|facilities|visitor|conference|building|id card|travel|expense)/.test(lower)) {
    return 'Administration';
  }
  return 'IT';
}

const askCache = new Map<string, { expiresAt: number; payload: unknown }>();
const ASK_CACHE_TTL_MS = 5 * 60 * 1000;

function getCachedAskResponse(cacheKey: string): unknown | null {
  const hit = askCache.get(cacheKey);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    askCache.delete(cacheKey);
    return null;
  }
  return hit.payload;
}

function setCachedAskResponse(cacheKey: string, payload: unknown): void {
  if (askCache.size >= 150) {
    const oldestKey = askCache.keys().next().value;
    if (oldestKey) askCache.delete(oldestKey);
  }
  askCache.set(cacheKey, { expiresAt: Date.now() + ASK_CACHE_TTL_MS, payload });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'smartdesk-ai' });
  });

  // Auth Helpers (scrypt password hashing & timing-safe matching)
  app.post('/api/auth/hash', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    res.json({ passwordHash: hashPassword(password) });
  });

  app.post('/api/auth/verify', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const passwordHash = typeof req.body?.passwordHash === 'string' ? req.body.passwordHash : '';
    const uid = safeString(req.body?.uid, 128);
    const email = safeString(req.body?.email, 200);
    const role = safeString(req.body?.role, 50);

    if (!password || !passwordHash || !uid) {
      res.status(400).json({ valid: false, error: 'Email and password are required.' });
      return;
    }
    if (!verifyPassword(password, passwordHash)) {
      res.status(401).json({ valid: false, error: 'Invalid email or password.' });
      return;
    }
    const token = issueSessionToken({ uid, email, role });
    res.json({ valid: true, token });
  });

  app.get('/api/auth/session', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ valid: false, error: 'Session expired or invalid.' });
      return;
    }
    res.json({ valid: true, user: session });
  });

  // 1. Knowledge-Grounded AI Assistant (/api/ai/ask)
  app.post('/api/ai/ask', requireAuthSession, async (req, res) => {
    try {
      const question = safeString(req.body?.question, 1500);
      const userRole = safeString(req.body?.userRole, 50) || 'End Employee';
      const kbArticles = sanitizeKBArticles(req.body?.kbArticles);
      const categories = Array.isArray(req.body?.categories)
        ? (req.body.categories as unknown[])
            .slice(0, 25)
            .map((c) => ({
              name: safeString((c as Record<string, unknown>)?.name, 100),
              department: safeString((c as Record<string, unknown>)?.department, 40),
            }))
            .filter((c) => c.name)
        : [];

      if (!question) {
        res.status(400).json({ error: 'Question is required.' });
        return;
      }

      // Fast path when no published Knowledge Base guides exist yet
      if (kbArticles.length === 0) {
        const inferredDept = inferDepartmentFromText(question);
        const matchingCategory =
          categories.find((c) => c.department === inferredDept)?.name ||
          categories[0]?.name ||
          (inferredDept === 'HR' ? 'HR Policy' : inferredDept === 'Administration' ? 'Workplace & Facilities' : 'General IT');
        res.json({
          answer:
            'There are currently no published Knowledge Base guides covering this topic. You can submit a support ticket below so the right department team can assist you directly.',
          confidence: 'Low',
          citedArticles: [],
          needsTicket: true,
          ticketDraft: {
            title: question.slice(0, 100),
            description: question,
            category: matchingCategory,
            department: inferredDept,
            priority: 'Medium',
          },
        });
        return;
      }

      const relevantArticles = selectTopKBArticles(question, kbArticles, 5);
      const kbFingerprint = relevantArticles.map((a) => `${a.id}:${a.title.length}:${a.content.length}`).join('|');
      const cacheKey = `${userRole}::${question.toLowerCase()}::${kbFingerprint}`;
      const cached = getCachedAskResponse(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const kbContext = relevantArticles
        .map(
          (a, idx) =>
            `[${idx + 1}] ID:${a.id} | ${a.title} (${a.department}/${a.category})\nKeys:${a.keywords.join(',')}\n${a.content}${a.procedureSteps.length > 0 ? `\nSteps:${a.procedureSteps.map((s, i) => `${i + 1}.${s}`).join(' | ')}` : ''}`
        )
        .join('\n\n');

      const catContext = categories.map((c) => `${c.name}(${c.department})`).join(', ') || 'IT, HR, Administration';

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: FAST_MODEL_NAME,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          `You are SmartDesk AI assisting a ${userRole}. ` +
          'Reply concisely (2-4 sentences or crisp steps) strictly using the provided Published KB articles. Never invent policies or mention SLA/SLAs. ' +
          'If the KB lacks a complete answer, explain what is missing, set needsTicket=true, and fill ticketDraft using a provided category and department (IT, HR, or Administration). Cite matching article IDs and titles.',
        input: `Categories: ${catContext}\n\nKB Articles:\n${kbContext}\n\nQuestion: ${question}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              confidence: { type: 'string', enum: ['High', 'Medium', 'Low'] },
              citedArticles: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    title: { type: 'string' },
                    category: { type: 'string' },
                  },
                  required: ['id', 'title', 'category'],
                },
              },
              needsTicket: { type: 'boolean' },
              ticketDraft: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  description: { type: 'string' },
                  category: { type: 'string' },
                  department: { type: 'string', enum: ['IT', 'HR', 'Administration'] },
                  priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] },
                },
                required: ['title', 'description', 'category', 'department', 'priority'],
              },
            },
            required: ['answer', 'confidence', 'citedArticles', 'needsTicket', 'ticketDraft'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }
      const parsed = JSON.parse(rawText);
      setCachedAskResponse(cacheKey, parsed);
      res.json(parsed);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to process AI question.';
      res.status(500).json({ error: message });
    }
  });

  // 2. Suggested Category & KB Deflection (/api/ai/suggest-category)
  app.post('/api/ai/suggest-category', requireAuthSession, async (req, res) => {
    try {
      const title = safeString(req.body?.title, 240);
      const description = safeString(req.body?.description, 4000);
      const kbArticles = sanitizeKBArticles(req.body?.kbArticles);
      const categories = Array.isArray(req.body?.categories)
        ? (req.body.categories as unknown[])
            .slice(0, 25)
            .map((c) => ({
              id: safeString((c as Record<string, unknown>)?.id, 128),
              name: safeString((c as Record<string, unknown>)?.name, 100),
              department: safeString((c as Record<string, unknown>)?.department, 40),
              description: safeString((c as Record<string, unknown>)?.description, 300),
            }))
            .filter((c) => c.name)
        : [];

      if (!title && !description) {
        res.status(400).json({ error: 'Ticket title or description is required.' });
        return;
      }

      const topArticles = selectTopKBArticles(`${title} ${description}`, kbArticles, 8);
      const catList = categories
        .map((c) => `- ${c.name} (Dept: ${c.department}): ${c.description}`)
        .join('\n');
      const kbList = topArticles
        .map((a) => `- ID: ${a.id} | Title: ${a.title} | Dept: ${a.department} | Category: ${a.category} | Keywords: ${a.keywords.join(', ')}`)
        .join('\n');

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: FAST_MODEL_NAME,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You triage employee support drafts. Pick the single best matching Support Category from the provided list, suggest an appropriate priority (Critical, High, Medium, Low), and identify up to 3 relevant Knowledge Base articles that might resolve the issue before submitting a ticket.',
        input: `Support Categories:\n${catList}\n\nPublished KB Articles:\n${kbList}\n\nDraft Title: ${title}\nDraft Description: ${description}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              suggestedCategory: { type: 'string' },
              suggestedDepartment: { type: 'string', enum: ['IT', 'HR', 'Administration'] },
              suggestedPriority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] },
              reasoning: { type: 'string' },
              deflectionArticles: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    title: { type: 'string' },
                    relevanceNote: { type: 'string' },
                  },
                  required: ['id', 'title', 'relevanceNote'],
                },
              },
            },
            required: ['suggestedCategory', 'suggestedDepartment', 'suggestedPriority', 'reasoning', 'deflectionArticles'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty classification response.' });
        return;
      }
      res.json(JSON.parse(rawText));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to suggest category.';
      res.status(500).json({ error: message });
    }
  });

  // 3. Concise Ticket Summary (/api/ai/summarize-ticket)
  app.post('/api/ai/summarize-ticket', requireAuthSession, async (req, res) => {
    try {
      const ticketNumber = safeString(req.body?.ticketNumber, 32);
      const title = safeString(req.body?.title, 240);
      const description = safeString(req.body?.description, 6000);
      const status = safeString(req.body?.status, 40);
      const priority = safeString(req.body?.priority, 40);
      const resolution = safeString(req.body?.resolution, 3000);
      const comments = Array.isArray(req.body?.comments)
        ? (req.body.comments as unknown[])
            .slice(0, 40)
            .map((c) => {
              const rec = c as Record<string, unknown>;
              return `[${safeString(rec?.authorName, 100)} (${safeString(rec?.authorRole, 40)}${rec?.isInternalNote ? ' - Internal Note' : ''})]: ${safeString(rec?.body, 1500)}`;
            })
            .join('\n')
        : '';

      if (!title || !description) {
        res.status(400).json({ error: 'Ticket title and description are required.' });
        return;
      }

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        generation_config: { thinking_level: 'low' },
        system_instruction:
          'Summarize the support ticket concisely and factually for a support specialist. Never mention SLA or SLAs. Keep each field crisp and actionable.',
        input: `Ticket ${ticketNumber}: ${title}\nStatus: ${status} | Priority: ${priority}\nDescription: ${description}\nResolution Notes: ${resolution || 'None yet'}\n\nComment Thread:\n${comments || 'No comments yet.'}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string', description: '2-sentence executive summary of the ticket.' },
              keyIssue: { type: 'string', description: 'Core technical or operational issue.' },
              actionsTaken: { type: 'string', description: 'Steps already attempted or documented.' },
              nextStep: { type: 'string', description: 'Recommended immediate next step.' },
            },
            required: ['summary', 'keyIssue', 'actionsTaken', 'nextStep'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty summary.' });
        return;
      }
      const parsed = JSON.parse(rawText);
      res.json({
        ...parsed,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to summarize ticket.';
      res.status(500).json({ error: message });
    }
  });

  // 4. Agent KB-Grounded Draft Reply (/api/ai/draft-reply)
  app.post('/api/ai/draft-reply', requireAuthSession, async (req, res) => {
    try {
      const ticketNumber = safeString(req.body?.ticketNumber, 32);
      const title = safeString(req.body?.title, 240);
      const description = safeString(req.body?.description, 6000);
      const requesterName = safeString(req.body?.requesterName, 120);
      const kbArticles = sanitizeKBArticles(req.body?.kbArticles);
      const comments = Array.isArray(req.body?.comments)
        ? (req.body.comments as unknown[])
            .slice(0, 30)
            .map((c) => {
              const rec = c as Record<string, unknown>;
              return `${safeString(rec?.authorName, 100)}: ${safeString(rec?.body, 1200)}`;
            })
            .join('\n')
        : '';

      if (!title || !description) {
        res.status(400).json({ error: 'Ticket details are required.' });
        return;
      }

      const relevantKB = selectTopKBArticles(`${title} ${description}`, kbArticles, 5);
      const kbContext = relevantKB
        .map((a) => `ID: ${a.id} | Title: ${a.title}\nContent: ${a.content}\nSteps: ${a.procedureSteps.join(' -> ')}`)
        .join('\n\n');

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: FAST_MODEL_NAME,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are drafting a practical, polite, Microsoft-style internal support response on behalf of a SmartDesk support specialist. Ground troubleshooting steps in the provided Knowledge Base articles. Never mention SLA or SLAs.',
        input: `Ticket ${ticketNumber} from ${requesterName || 'Employee'}\nTitle: ${title}\nDescription: ${description}\nRecent Thread:\n${comments || 'None'}\n\nKnowledge Base Reference:\n${kbContext}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              draftReply: { type: 'string', description: 'Ready-to-send reply message to the employee.' },
              referencedArticles: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    title: { type: 'string' },
                  },
                  required: ['id', 'title'],
                },
              },
            },
            required: ['draftReply', 'referencedArticles'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty draft reply.' });
        return;
      }
      res.json(JSON.parse(rawText));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to draft reply.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartDesk AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
