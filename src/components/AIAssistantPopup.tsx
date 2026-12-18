import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Loader2, MessageCircle, Plus, Send, Sparkles, X } from 'lucide-react';
import type {
  AIAssistantResponse,
  KBArticle,
  SupportCategory,
  UserProfile,
} from '../models/types';
import { smartDeskService } from '../services/FirestoreSmartDeskService';
import type { TicketDraftPrefill } from './TicketCreateModal';

interface ChatTurn {
  id: string;
  question: string;
  response?: AIAssistantResponse;
  error?: string;
}

interface AIAssistantPopupProps {
  isOpen: boolean;
  initialPrompt: string | null;
  user: UserProfile;
  kbArticles: KBArticle[];
  categories: SupportCategory[];
  onToggle: (open: boolean) => void;
  onClearInitialPrompt: () => void;
  onOpenArticle: (article: KBArticle) => void;
  onCreateTicketFromAI: (prefill: TicketDraftPrefill) => void;
}

const STARTER_QUESTIONS = [
  'How do I refresh my GlobalProtect VPN certificate?',
  'How do I reset Microsoft Authenticator on a new phone?',
  'What is the annual PTO carryover policy?',
];

export const AIAssistantPopup: React.FC<AIAssistantPopupProps> = ({
  isOpen,
  initialPrompt,
  user,
  kbArticles,
  categories,
  onToggle,
  onClearInitialPrompt,
  onOpenArticle,
  onCreateTicketFromAI,
}) => {
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, loading]);

  const submitQuestion = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || loading) return;

    const turnId = `ai_${Date.now()}`;
    setTurns((prev) => [...prev, { id: turnId, question: clean }]);
    setInput('');
    setLoading(true);
    try {
      const res = await smartDeskService.askAIAssistant(clean, user.role, kbArticles, categories);
      setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, response: res } : t)));
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? { ...t, error: err instanceof Error ? err.message : 'Unable to reach SmartDesk AI.' }
            : t
        )
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && initialPrompt) {
      const q = initialPrompt;
      onClearInitialPrompt();
      submitQuestion(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialPrompt]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggle(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onToggle]);

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {isOpen ? (
        <div
          className="w-[calc(100vw-2.5rem)] sm:w-[400px] h-[520px] max-h-[80vh] bg-white border border-slate-200 rounded-lg shadow-xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="SmartDesk AI Assistant"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#0F6CBD] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">AI Assistant</p>
                <p className="text-[11px] text-white/80 truncate">Grounded in Published KB</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggle(false)}
              aria-label="Minimize AI Assistant"
              className="p-1 text-white/80 hover:text-white hover:bg-white/10 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
            {turns.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Ask a question about IT setup, HR policies, or workplace access. Answers cite published Knowledge Base guides directly.
                </p>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">Starter Questions</p>
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => submitQuestion(q)}
                      className="w-full text-left px-3 py-2 text-xs text-slate-800 bg-white border border-slate-200 rounded-md hover:border-[#0F6CBD] transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((turn) => (
                <div key={turn.id} className="space-y-2">
                  <div className="flex justify-end">
                    <div className="max-w-[85%] px-3 py-2 text-xs text-white bg-[#0F6CBD] rounded-md">
                      {turn.question}
                    </div>
                  </div>

                  {!turn.response && !turn.error && (
                    <div className="px-3 py-2 text-xs text-slate-500 bg-white border border-slate-200 rounded-md flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F6CBD]" />
                      <span>Searching published Knowledge Base...</span>
                    </div>
                  )}

                  {turn.error && (
                    <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
                      {turn.error}
                    </div>
                  )}

                  {turn.response && (
                    <div className="p-3 bg-white border border-slate-200 rounded-md space-y-2.5 text-xs">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-900">SmartDesk AI</span>
                        <span>Confidence: {turn.response.confidence}</span>
                      </div>

                      <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                        {turn.response.answer}
                      </p>

                      {turn.response.citedArticles.length > 0 && (
                        <div className="pt-2 border-t border-slate-200 space-y-1">
                          <p className="text-[11px] font-semibold text-slate-500">Cited KB Guides</p>
                          {turn.response.citedArticles.map((cite) => {
                            const matched = kbArticles.find((a) => a.id === cite.id);
                            return (
                              <button
                                key={cite.id}
                                type="button"
                                onClick={() => matched && onOpenArticle(matched)}
                                className="w-full text-left inline-flex items-center gap-1.5 text-[11px] font-medium text-[#0F6CBD] hover:underline"
                              >
                                <BookOpen className="w-3 h-3 shrink-0" />
                                <span className="truncate">{cite.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">
                          {turn.response.needsTicket ? 'Manual support recommended' : 'Need further help?'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onCreateTicketFromAI({
                              title: turn.response?.ticketDraft.title || turn.question,
                              description: turn.response?.ticketDraft.description || turn.question,
                              category: turn.response?.ticketDraft.category,
                              department: turn.response?.ticketDraft.department,
                              priority: turn.response?.ticketDraft.priority,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0F6CBD] rounded hover:bg-[#0c5aa0] shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          Create Ticket
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuestion(input);
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a support question..."
              className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send question"
              className="p-2 text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onToggle(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-full shadow-md transition-colors whitespace-nowrap"
        >
          <MessageCircle className="w-4 h-4" />
          AI Assistant
        </button>
      )}
    </div>
  );
};
