import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QuerySnapshot,
  type DocumentData,
} from 'firebase/firestore';
import {
  db,
  getSessionToken,
  getSessionUser,
  handleFirestoreError,
  OperationType,
} from '../firebase/firebaseClient';
import { emailToCredId, postAuthHash } from './authService';
import {
  normalizeUserRole,
  type AgentDirectoryEntry,
  type AIAssistantResponse,
  type AICategorySuggestion,
  type AIDraftReplyResponse,
  type AllowedAttachmentMime,
  type AttachmentMeta,
  type KBArticle,
  type SupportCategory,
  type Ticket,
  type TicketAISummary,
  type TicketComment,
  type TicketHistoryEntry,
  type UserProfile,
  type UserRole,
  type WorkflowNotification,
} from '../models/types';
import type {
  CreateTicketInput,
  ISmartDeskDataService,
  ProvisionUserInput,
  SaveCategoryInput,
  SaveKBArticleInput,
  UpdateTicketInput,
} from './ISmartDeskDataService';

const ALLOWED_MIMES: AllowedAttachmentMime[] = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
];

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapTicketDoc(d: DocumentData): Ticket {
  return {
    id: d.id,
    ticketNumber: d.ticketNumber,
    title: d.title,
    description: d.description,
    category: d.category,
    department: d.department,
    priority: d.priority,
    status: d.status,
    requesterId: d.requesterId,
    requesterName: d.requesterName,
    requesterEmail: d.requesterEmail ?? '',
    assignedToId: d.assignedToId ?? '',
    assignedToName: d.assignedToName ?? 'Unassigned',
    created: toIso(d.created),
    updatedAt: toIso(d.updatedAt),
    closedOn: d.closedOn ? toIso(d.closedOn) : null,
    displayDate: d.displayDate ?? toIso(d.created).slice(0, 10),
    resolvedDate: d.resolvedDate ?? null,
    resolution: d.resolution ?? '',
    aiSummary: d.aiSummary ?? null,
    workflowLog: Array.isArray(d.workflowLog) ? d.workflowLog : [],
    attachments: Array.isArray(d.attachments) ? d.attachments : [],
  };
}

function mapKBDoc(d: DocumentData): KBArticle {
  return {
    id: d.id,
    title: d.title,
    category: d.category,
    department: d.department,
    content: d.content,
    linkUrl: d.linkUrl ?? '',
    keywords: Array.isArray(d.keywords) ? d.keywords : [],
    procedureSteps: Array.isArray(d.procedureSteps) ? d.procedureSteps : [],
    publicationStatus: d.publicationStatus,
    ownerId: d.ownerId,
    ownerName: d.ownerName,
    lastReviewed: d.lastReviewed ?? toIso(d.updatedAt).slice(0, 10),
    helpfulCount: Number(d.helpfulCount ?? 0),
    viewCount: Number(d.viewCount ?? 0),
    attachments: Array.isArray(d.attachments) ? d.attachments : [],
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

async function compressImageIfNeeded(file: File): Promise<{ bytes: Uint8Array; mimeType: AllowedAttachmentMime }> {
  const mime = file.type as AllowedAttachmentMime;
  if (mime === 'application/pdf' || mime === 'image/svg+xml') {
    const buf = await file.arrayBuffer();
    if (buf.byteLength > 650_000) {
      throw new Error(`"${file.name}" exceeds the 650 KB attachment limit.`);
    }
    return { bytes: new Uint8Array(buf), mimeType: mime };
  }

  const rawBuf = await file.arrayBuffer();
  if (rawBuf.byteLength <= 420_000) {
    return { bytes: new Uint8Array(rawBuf), mimeType: mime };
  }

  const bitmap = await createImageBitmap(file);
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to process image attachment.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82)
  );
  if (!blob) throw new Error('Image compression failed.');
  const compressedBuf = await blob.arrayBuffer();
  if (compressedBuf.byteLength > 650_000) {
    throw new Error(`"${file.name}" is still too large after compression (max 650 KB).`);
  }
  return { bytes: new Uint8Array(compressedBuf), mimeType: 'image/jpeg' };
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const blobUrlCache = new Map<string, { blobUrl: string; fileName: string; mimeType: string }>();

export class FirestoreSmartDeskService implements ISmartDeskDataService {
  subscribeTickets(
    user: UserProfile,
    onData: (tickets: Ticket[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'tickets';
    if (user.role === 'Administrator') {
      const q = query(collection(db, path), limit(150));
      return onSnapshot(
        q,
        (snap) => {
          const list = snap.docs.map((d) => mapTicketDoc(d.data()));
          list.sort((a, b) => b.created.localeCompare(a.created));
          onData(list);
        },
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
    }

    if (user.role === 'End Employee') {
      const q = query(collection(db, path), where('requesterId', '==', user.uid), limit(100));
      return onSnapshot(
        q,
        (snap) => {
          const list = snap.docs.map((d) => mapTicketDoc(d.data()));
          list.sort((a, b) => b.created.localeCompare(a.created));
          onData(list);
        },
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
    }

    // Support Team Member or Support Admin: merge RBAC-safe queries so personal, assigned (any dept), and IT-scoped tickets all load cleanly
    const map = new Map<string, Ticket>();
    let snapPrimary: QuerySnapshot<DocumentData> | null = null;
    let snapAssigned: QuerySnapshot<DocumentData> | null = null;
    let snapPersonal: QuerySnapshot<DocumentData> | null = null;

    const emitMerged = () => {
      map.clear();
      snapPrimary?.docs.forEach((d) => {
        const t = mapTicketDoc(d.data());
        map.set(t.id, t);
      });
      snapAssigned?.docs.forEach((d) => {
        const t = mapTicketDoc(d.data());
        map.set(t.id, t);
      });
      snapPersonal?.docs.forEach((d) => {
        const t = mapTicketDoc(d.data());
        map.set(t.id, t);
      });
      const list = Array.from(map.values()).sort((a, b) => b.created.localeCompare(a.created));
      onData(list);
    };

    const assignedQuery = query(collection(db, path), where('assignedToId', '==', user.uid), limit(120));
    const personalQuery = query(collection(db, path), where('requesterId', '==', user.uid), limit(60));

    const unsubAssigned = onSnapshot(
      assignedQuery,
      (snap) => {
        snapAssigned = snap;
        emitMerged();
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    const unsubPersonal = onSnapshot(
      personalQuery,
      (snap) => {
        snapPersonal = snap;
        emitMerged();
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    let unsubPrimary: (() => void) | null = null;
    if (
      user.role === 'Support Admin' &&
      (user.department === 'IT' || user.department === 'HR' || user.department === 'Administration')
    ) {
      const deptQuery = query(collection(db, path), where('department', '==', user.department), limit(120));
      unsubPrimary = onSnapshot(
        deptQuery,
        (snap) => {
          snapPrimary = snap;
          emitMerged();
        },
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
    }

    return () => {
      unsubAssigned();
      unsubPersonal();
      unsubPrimary?.();
    };
  }

  async getTicketById(ticketId: string): Promise<Ticket | null> {
    if (!ticketId) return null;
    const path = `tickets/${ticketId}`;
    try {
      const snap = await getDoc(doc(db, 'tickets', ticketId));
      if (!snap.exists()) return null;
      return mapTicketDoc(snap.data());
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  subscribeTicketComments(
    ticket: Ticket,
    user: UserProfile,
    onData: (comments: TicketComment[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = `tickets/${ticket.id}/comments`;
    const canViewInternal =
      user.role === 'Administrator' ||
      (user.role === 'Support Admin' && (ticket.department === user.department || ticket.assignedToId === user.uid)) ||
      (user.role === 'Support Team Member' && ticket.assignedToId === user.uid);

    const q = canViewInternal
      ? query(collection(db, 'tickets', ticket.id, 'comments'), limit(100))
      : query(
          collection(db, 'tickets', ticket.id, 'comments'),
          where('isInternalNote', '==', false),
          limit(100)
        );

    return onSnapshot(
      q,
      (snap) => {
        const list: TicketComment[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            ticketId: data.ticketId,
            authorId: data.authorId,
            authorName: data.authorName,
            authorRole: data.authorRole,
            body: data.body,
            isInternalNote: Boolean(data.isInternalNote),
            createdAt: toIso(data.createdAt),
          };
        });
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        onData(list);
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  subscribeKBArticles(
    user: UserProfile,
    onData: (articles: KBArticle[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'kb_articles';
    if (user.role === 'Administrator') {
      const q = query(collection(db, path), limit(100));
      return onSnapshot(
        q,
        (snap) => {
          const list = snap.docs.map((d) => mapKBDoc(d.data()));
          list.sort((a, b) => b.helpfulCount - a.helpfulCount);
          onData(list);
        },
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
    }

    if (user.role === 'End Employee') {
      const q = query(
        collection(db, path),
        where('publicationStatus', '==', 'Published'),
        limit(100)
      );
      return onSnapshot(
        q,
        (snap) => {
          const list = snap.docs.map((d) => mapKBDoc(d.data()));
          list.sort((a, b) => b.helpfulCount - a.helpfulCount);
          onData(list);
        },
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
    }

    // Support Admin & Support Team Member: published articles + own support department articles
    const supportDept =
      user.department === 'HR' || user.department === 'Administration' ? user.department : 'IT';
    let snapPublished: QuerySnapshot<DocumentData> | null = null;
    let snapDept: QuerySnapshot<DocumentData> | null = null;

    const emit = () => {
      const map = new Map<string, KBArticle>();
      snapPublished?.docs.forEach((d) => map.set(d.id, mapKBDoc(d.data())));
      snapDept?.docs.forEach((d) => map.set(d.id, mapKBDoc(d.data())));
      const list = Array.from(map.values()).sort((a, b) => b.helpfulCount - a.helpfulCount);
      onData(list);
    };

    const unsub1 = onSnapshot(
      query(collection(db, path), where('publicationStatus', '==', 'Published'), limit(100)),
      (snap) => {
        snapPublished = snap;
        emit();
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    const unsub2 = onSnapshot(
      query(collection(db, path), where('department', '==', supportDept), limit(80)),
      (snap) => {
        snapDept = snap;
        emit();
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return () => {
      unsub1();
      unsub2();
    };
  }

  subscribeCategories(
    user: UserProfile,
    onData: (categories: SupportCategory[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'support_categories';
    const q =
      user.role === 'Administrator'
        ? query(collection(db, path), limit(50))
        : query(collection(db, path), where('isActive', '==', true), limit(50));

    return onSnapshot(
      q,
      (snap) => {
        const list: SupportCategory[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: d.id,
            name: d.name,
            department: d.department,
            description: d.description ?? '',
            defaultAgentId: d.defaultAgentId ?? '',
            defaultAgentName: d.defaultAgentName ?? '',
            targetResponseHours: Number(d.targetResponseHours ?? 8),
            isActive: Boolean(d.isActive),
            createdAt: toIso(d.createdAt),
            updatedAt: toIso(d.updatedAt),
          };
        });
        list.sort((a, b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name));
        onData(list);
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  subscribeDirectory(
    onData: (entries: AgentDirectoryEntry[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'agent_directory';
    const q = query(collection(db, path), limit(150));
    return onSnapshot(
      q,
      (snap) => {
        const list: AgentDirectoryEntry[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            uid: d.uid,
            displayName: d.displayName,
            role: normalizeUserRole(d.role),
            department: d.department,
            jobTitle: d.jobTitle ?? '',
            avatarUrl: d.avatarUrl ?? '',
            isActive: Boolean(d.isActive),
            updatedAt: toIso(d.updatedAt),
          };
        });
        list.sort((a, b) => a.displayName.localeCompare(b.displayName));
        onData(list);
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  subscribeNotifications(
    userId: string,
    onData: (notifications: WorkflowNotification[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'notifications';
    const q = query(collection(db, path), where('recipientId', '==', userId), limit(60));
    return onSnapshot(
      q,
      (snap) => {
        const list: WorkflowNotification[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: d.id,
            recipientId: d.recipientId,
            ticketId: d.ticketId ?? '',
            ticketNumber: d.ticketNumber ?? '',
            title: d.title,
            message: d.message,
            type: d.type,
            isRead: Boolean(d.isRead),
            createdAt: toIso(d.createdAt),
          };
        });
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        onData(list);
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  subscribeTicketHistory(
    user: UserProfile,
    onData: (entries: TicketHistoryEntry[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    if (user.role !== 'Administrator') {
      onData([]);
      return () => {};
    }
    const path = 'ticket_history';
    const q = query(collection(db, path), limit(200));
    return onSnapshot(
      q,
      (snap) => {
        const list: TicketHistoryEntry[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: d.id,
            ticketId: d.ticketId,
            ticketLookup: d.ticketLookup,
            action: d.action,
            oldValue: d.oldValue,
            newValue: d.newValue,
            changedById: d.changedById,
            changedBy: d.changedBy,
            changedOn: toIso(d.changedOn),
          };
        });
        list.sort((a, b) => b.changedOn.localeCompare(a.changedOn));
        onData(list);
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  subscribeAllUsers(
    user: UserProfile,
    onData: (users: UserProfile[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    if (user.role !== 'Administrator') {
      onData([]);
      return () => {};
    }
    const path = 'users';
    const q = query(collection(db, path), limit(150));
    return onSnapshot(
      q,
      (snap) => {
        const list: UserProfile[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            uid: d.uid,
            email: d.email,
            displayName: d.displayName,
            role: normalizeUserRole(d.role),
            department: d.department,
            jobTitle: d.jobTitle ?? '',
            location: d.location ?? '',
            avatarUrl: d.avatarUrl ?? '',
            isActive: Boolean(d.isActive),
            createdAt: toIso(d.createdAt),
            updatedAt: toIso(d.updatedAt),
          };
        });
        list.sort((a, b) => a.displayName.localeCompare(b.displayName));
        onData(list);
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  private async uploadAttachmentsBatch(
    files: File[] | undefined,
    scopeType: 'ticket' | 'kb',
    parentId: string,
    department: string,
    ownerId: string,
    ownerName: string,
    assignedToId?: string
  ): Promise<{ metas: AttachmentMeta[]; payloads: Array<{ id: string; docData: Record<string, unknown> }> }> {
    if (!files || files.length === 0) return { metas: [], payloads: [] };

    const metas: AttachmentMeta[] = [];
    const payloads: Array<{ id: string; docData: Record<string, unknown> }> = [];

    for (const file of files.slice(0, 6)) {
      if (!ALLOWED_MIMES.includes(file.type as AllowedAttachmentMime)) {
        throw new Error(`Unsupported file type "${file.name}". Only PDF, PNG, JPG, WebP, and SVG are allowed.`);
      }
      const { bytes, mimeType } = await compressImageIfNeeded(file);
      const base64 = uint8ToBase64(bytes);
      const attId = makeId('att');
      const nowIso = new Date().toISOString();

      metas.push({
        id: attId,
        fileName: file.name.slice(0, 220),
        mimeType,
        sizeBytes: bytes.byteLength,
        uploadedBy: ownerName,
        uploadedAt: nowIso,
      });

      payloads.push({
        id: attId,
        docData: {
          id: attId,
          scopeType,
          parentId,
          department,
          ownerId,
          assignedToId: assignedToId ?? '',
          fileName: file.name.slice(0, 220),
          mimeType,
          sizeBytes: bytes.byteLength,
          dataBase64: base64,
          createdAt: serverTimestamp(),
        },
      });
    }

    return { metas, payloads };
  }

  async createTicket(
    input: CreateTicketInput,
    user: UserProfile,
    categories: SupportCategory[],
    directory: AgentDirectoryEntry[] = []
  ): Promise<Ticket> {
    const ticketId = makeId('tkt');
    const today = new Date().toISOString().slice(0, 10);

    // Resolve eligible assignees: strictly active Support Admin or Support Team Member in the ticket's department
    let deptAgents = directory.filter(
      (d) =>
        d.isActive &&
        d.department === input.department &&
        (d.role === 'Support Admin' || d.role === 'Support Team Member')
    );

    if (deptAgents.length === 0) {
      try {
        const dirSnap = await getDocs(
          query(collection(db, 'agent_directory'), where('department', '==', input.department), limit(50))
        );
        deptAgents = dirSnap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              uid: d.uid,
              displayName: d.displayName,
              role: normalizeUserRole(d.role),
              department: d.department,
              jobTitle: d.jobTitle ?? '',
              avatarUrl: d.avatarUrl ?? '',
              isActive: Boolean(d.isActive),
            } as AgentDirectoryEntry;
          })
          .filter(
            (d) =>
              d.isActive &&
              (d.role === 'Support Admin' || d.role === 'Support Team Member')
          );
      } catch {
        // Leave unassigned if directory lookup is unavailable
      }
    }

    const matchedCategory = categories.find(
      (c) => c.name === input.category && c.department === input.department
    );

    const categoryDefaultAgent = matchedCategory?.defaultAgentId
      ? deptAgents.find((a) => a.uid === matchedCategory.defaultAgentId)
      : undefined;

    const deptSupportAdmin = deptAgents.find((a) => a.role === 'Support Admin');
    const deptSupportMember = deptAgents.find((a) => a.role === 'Support Team Member');
    const resolvedAgent = categoryDefaultAgent ?? deptSupportAdmin ?? deptSupportMember ?? null;

    const defaultAgentId = resolvedAgent?.uid || '';
    const defaultAgentName = resolvedAgent?.displayName || 'Unassigned';

    let ticketNumber = 'SD-1041';
    try {
      const counterRef = doc(db, 'system', 'counters');
      ticketNumber = await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        const currentSeq = snap.exists() ? Number(snap.data().nextTicketSeq ?? 1045) : 1045;
        if (snap.exists()) {
          tx.update(counterRef, { nextTicketSeq: currentSeq + 1 });
        } else {
          tx.set(counterRef, { nextTicketSeq: currentSeq + 1 });
        }
        return `SD-${currentSeq}`;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'system/counters');
    }

    const { metas, payloads } = await this.uploadAttachmentsBatch(
      input.files,
      'ticket',
      ticketId,
      input.department,
      user.uid,
      user.displayName,
      defaultAgentId
    );

    const workflowLog = [
      `${today}: Ticket ${ticketNumber} created by ${user.displayName} (${input.department} · ${input.category}).`,
      `${today}: Routed to ${defaultAgentName}.`,
    ];

    try {
      const batch = writeBatch(db);
      const ticketData = {
        id: ticketId,
        ticketNumber,
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category,
        department: input.department,
        priority: input.priority,
        status: 'New' as const,
        requesterId: user.uid,
        requesterName: user.displayName,
        requesterEmail: user.email,
        assignedToId: defaultAgentId,
        assignedToName: defaultAgentName,
        created: serverTimestamp(),
        updatedAt: serverTimestamp(),
        closedOn: null,
        displayDate: today,
        resolvedDate: null,
        resolution: '',
        aiSummary: null,
        workflowLog,
        attachments: metas,
      };

      batch.set(doc(db, 'tickets', ticketId), ticketData);

      for (const p of payloads) {
        batch.set(doc(db, 'attachments', p.id), p.docData);
      }

      const histId = makeId('hist');
      batch.set(doc(db, 'ticket_history', histId), {
        id: histId,
        ticketId,
        ticketLookup: ticketNumber,
        action: 'Ticket Created',
        oldValue: 'None',
        newValue: `Status: New | Priority: ${input.priority} | Dept: ${input.department} | Assignee: ${defaultAgentName}`,
        changedById: user.uid,
        changedBy: user.displayName,
        changedOn: serverTimestamp(),
      });

      if (defaultAgentId && defaultAgentId !== user.uid) {
        const nId = makeId('notif');
        batch.set(doc(db, 'notifications', nId), {
          id: nId,
          recipientId: defaultAgentId,
          ticketId,
          ticketNumber,
          title: `New ${input.priority} Ticket ${ticketNumber}`,
          message: `${user.displayName} submitted "${input.title.trim().slice(0, 120)}".`,
          type: 'ticket_created',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();

      return {
        ...ticketData,
        created: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        closedOn: null,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tickets/${ticketId}`);
    }
  }

  async updateTicket(
    ticket: Ticket,
    updates: UpdateTicketInput,
    user: UserProfile
  ): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const batch = writeBatch(db);
    const logs = [...ticket.workflowLog];
    const historyEntries: Array<{ action: string; oldVal: string; newVal: string }> = [];

    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    if (updates.status && updates.status !== ticket.status) {
      updatePayload.status = updates.status;
      logs.push(`${today}: Status changed from ${ticket.status} to ${updates.status} by ${user.displayName}.`);
      historyEntries.push({
        action: 'Status Changed',
        oldVal: ticket.status,
        newVal: updates.status,
      });
      if (updates.status === 'Closed') {
        updatePayload.closedOn = serverTimestamp();
        updatePayload.resolvedDate = today;
      } else if (updates.status === 'Resolved') {
        updatePayload.resolvedDate = today;
      } else {
        updatePayload.closedOn = null;
        updatePayload.resolvedDate = null;
      }
    }

    if (updates.priority && updates.priority !== ticket.priority) {
      updatePayload.priority = updates.priority;
      logs.push(`${today}: Priority changed from ${ticket.priority} to ${updates.priority} by ${user.displayName}.`);
      historyEntries.push({
        action: updates.priority === 'Critical' ? 'Escalated to Critical' : 'Priority Changed',
        oldVal: ticket.priority,
        newVal: updates.priority,
      });
    }

    if (updates.category && updates.category !== ticket.category) {
      updatePayload.category = updates.category;
      historyEntries.push({
        action: 'Category Changed',
        oldVal: ticket.category,
        newVal: updates.category,
      });
    }

    if (updates.department && updates.department !== ticket.department) {
      updatePayload.department = updates.department;
      historyEntries.push({
        action: 'Department Changed',
        oldVal: ticket.department,
        newVal: updates.department,
      });
    }

    if (updates.assignedToId !== undefined && updates.assignedToId !== ticket.assignedToId) {
      const nextDept = updates.department ?? ticket.department;
      if (user.role === 'Support Admin' && !updates.assignedToId) {
        throw new Error('Support Admins cannot unassign tickets.');
      }
      if (updates.assignedToId) {
        const targetSnap = await getDoc(doc(db, 'agent_directory', updates.assignedToId));
        if (!targetSnap.exists()) {
          throw new Error('Selected assignee does not exist in the directory.');
        }
        const targetData = targetSnap.data();
        const targetRole = normalizeUserRole(targetData?.role);
        const targetDept = targetData?.department;
        if (targetDept !== nextDept) {
          throw new Error(
            `Only ${nextDept} Support Admin or ${nextDept} Support Team Members can be assigned to ${nextDept} tickets.`
          );
        }
        if (user.role === 'Support Admin') {
          if (targetRole !== 'Support Team Member') {
            throw new Error(
              `Support Admins can only assign tickets to ${nextDept} Support Team Members.`
            );
          }
        } else if (targetRole !== 'Support Admin' && targetRole !== 'Support Team Member') {
          throw new Error(
            `Only ${nextDept} Support Admin or ${nextDept} Support Team Members can be assigned to ${nextDept} tickets.`
          );
        }
      }
      const nextName = updates.assignedToName || 'Unassigned';
      updatePayload.assignedToId = updates.assignedToId;
      updatePayload.assignedToName = nextName;
      logs.push(`${today}: Assigned from ${ticket.assignedToName || 'Unassigned'} to ${nextName} by ${user.displayName}.`);
      historyEntries.push({
        action: 'Assigned Agent',
        oldVal: ticket.assignedToName || 'Unassigned',
        newVal: nextName,
      });

      if (updates.assignedToId && updates.assignedToId !== user.uid) {
        const nId = makeId('notif');
        batch.set(doc(db, 'notifications', nId), {
          id: nId,
          recipientId: updates.assignedToId,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          title: `Ticket ${ticket.ticketNumber} Assigned to You`,
          message: `${user.displayName} assigned "${ticket.title.slice(0, 120)}" to you.`,
          type: 'ticket_assigned',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }
    }

    if (updates.resolution !== undefined && updates.resolution !== ticket.resolution) {
      updatePayload.resolution = updates.resolution;
      historyEntries.push({
        action: 'Resolution Updated',
        oldVal: ticket.resolution ? ticket.resolution.slice(0, 200) : 'Empty',
        newVal: updates.resolution.slice(0, 200) || 'Cleared',
      });
    }

    if (updates.aiSummary !== undefined) {
      updatePayload.aiSummary = updates.aiSummary;
    }

    if (updates.files && updates.files.length > 0) {
      const { metas, payloads } = await this.uploadAttachmentsBatch(
        updates.files,
        'ticket',
        ticket.id,
        ticket.department,
        user.uid,
        user.displayName,
        ticket.assignedToId
      );
      const mergedAtts = [...ticket.attachments, ...metas].slice(0, 10);
      updatePayload.attachments = mergedAtts;
      for (const p of payloads) {
        batch.set(doc(db, 'attachments', p.id), p.docData);
      }
      logs.push(`${today}: ${metas.length} attachment(s) added by ${user.displayName}.`);
      historyEntries.push({
        action: 'Attachments Added',
        oldVal: `${ticket.attachments.length} file(s)`,
        newVal: `${mergedAtts.length} file(s) (${metas.map((m) => m.fileName).join(', ')})`,
      });
    }

    updatePayload.workflowLog = logs.slice(-30);

    try {
      batch.update(doc(db, 'tickets', ticket.id), updatePayload);

      for (const h of historyEntries) {
        const histId = makeId('hist');
        batch.set(doc(db, 'ticket_history', histId), {
          id: histId,
          ticketId: ticket.id,
          ticketLookup: ticket.ticketNumber,
          action: h.action,
          oldValue: h.oldVal,
          newValue: h.newVal,
          changedById: user.uid,
          changedBy: user.displayName,
          changedOn: serverTimestamp(),
        });
      }

      if (
        (updates.status || updates.priority === 'Critical') &&
        ticket.requesterId !== user.uid &&
        !ticket.requesterId.startsWith('emp_')
      ) {
        const nId = makeId('notif');
        batch.set(doc(db, 'notifications', nId), {
          id: nId,
          recipientId: ticket.requesterId,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          title:
            updates.priority === 'Critical'
              ? `Ticket ${ticket.ticketNumber} Escalated to Critical`
              : `Ticket ${ticket.ticketNumber} Updated`,
          message: updates.status
            ? `Status changed to ${updates.status} by ${user.displayName}.`
            : `Priority escalated to Critical by ${user.displayName}.`,
          type: updates.priority === 'Critical' ? 'escalated' : 'status_changed',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tickets/${ticket.id}`);
    }
  }

  async reopenTicket(ticket: Ticket, user: UserProfile): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const batch = writeBatch(db);
    const logs = [
      ...ticket.workflowLog,
      `${today}: Reopened by ${user.displayName} (status reset to New).`,
    ].slice(-30);

    try {
      batch.update(doc(db, 'tickets', ticket.id), {
        status: 'New',
        closedOn: null,
        resolvedDate: null,
        workflowLog: logs,
        updatedAt: serverTimestamp(),
      });

      const histId = makeId('hist');
      batch.set(doc(db, 'ticket_history', histId), {
        id: histId,
        ticketId: ticket.id,
        ticketLookup: ticket.ticketNumber,
        action: 'Ticket Reopened',
        oldValue: ticket.status,
        newValue: 'New',
        changedById: user.uid,
        changedBy: user.displayName,
        changedOn: serverTimestamp(),
      });

      if (ticket.assignedToId && ticket.assignedToId !== user.uid) {
        const nId = makeId('notif');
        batch.set(doc(db, 'notifications', nId), {
          id: nId,
          recipientId: ticket.assignedToId,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          title: `Ticket ${ticket.ticketNumber} Reopened`,
          message: `${user.displayName} reopened "${ticket.title.slice(0, 100)}".`,
          type: 'status_changed',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tickets/${ticket.id}`);
    }
  }

  async addTicketComment(
    ticket: Ticket,
    body: string,
    isInternalNote: boolean,
    user: UserProfile
  ): Promise<void> {
    const cleanBody = body.trim();
    if (!cleanBody) return;
    const commentId = makeId('cmt');
    const today = new Date().toISOString().slice(0, 10);
    const batch = writeBatch(db);

    try {
      batch.set(doc(db, 'tickets', ticket.id, 'comments', commentId), {
        id: commentId,
        ticketId: ticket.id,
        authorId: user.uid,
        authorName: user.displayName,
        authorRole: user.role,
        body: cleanBody,
        isInternalNote,
        createdAt: serverTimestamp(),
      });

      const logs = [
        ...ticket.workflowLog,
        `${today}: ${isInternalNote ? 'Internal support note' : 'Reply'} posted by ${user.displayName}.`,
      ].slice(-30);

      batch.update(doc(db, 'tickets', ticket.id), {
        workflowLog: logs,
        updatedAt: serverTimestamp(),
      });

      const histId = makeId('hist');
      batch.set(doc(db, 'ticket_history', histId), {
        id: histId,
        ticketId: ticket.id,
        ticketLookup: ticket.ticketNumber,
        action: isInternalNote ? 'Internal Note Added' : 'Public Comment Added',
        oldValue: '-',
        newValue: cleanBody.slice(0, 300),
        changedById: user.uid,
        changedBy: user.displayName,
        changedOn: serverTimestamp(),
      });

      const notifyRecipient =
        user.uid === ticket.requesterId
          ? ticket.assignedToId
          : !isInternalNote && !ticket.requesterId.startsWith('emp_')
            ? ticket.requesterId
            : '';

      if (notifyRecipient && notifyRecipient !== user.uid) {
        const nId = makeId('notif');
        batch.set(doc(db, 'notifications', nId), {
          id: nId,
          recipientId: notifyRecipient,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          title: `New Reply on ${ticket.ticketNumber}`,
          message: `${user.displayName}: ${cleanBody.slice(0, 120)}`,
          type: 'comment_added',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tickets/${ticket.id}/comments/${commentId}`);
    }
  }

  async saveKBArticle(
    input: SaveKBArticleInput,
    existing: KBArticle | null,
    user: UserProfile
  ): Promise<string> {
    const id = existing?.id || input.id || makeId('kb');
    const today = new Date().toISOString().slice(0, 10);
    const { metas, payloads } = await this.uploadAttachmentsBatch(
      input.files,
      'kb',
      id,
      input.department,
      user.uid,
      user.displayName
    );

    const batch = writeBatch(db);
    for (const p of payloads) {
      batch.set(doc(db, 'attachments', p.id), p.docData);
    }

    try {
      if (existing) {
        const mergedAttachments = [...existing.attachments, ...metas].slice(0, 10);
        batch.update(doc(db, 'kb_articles', id), {
          title: input.title.trim(),
          category: input.category,
          department: input.department,
          content: input.content.trim(),
          linkUrl: input.linkUrl?.trim() || '',
          keywords: input.keywords.slice(0, 15),
          procedureSteps: input.procedureSteps.slice(0, 20),
          publicationStatus: input.publicationStatus,
          lastReviewed: today,
          attachments: mergedAttachments,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'kb_articles', id), {
          id,
          title: input.title.trim(),
          category: input.category,
          department: input.department,
          content: input.content.trim(),
          linkUrl: input.linkUrl?.trim() || '',
          keywords: input.keywords.slice(0, 15),
          procedureSteps: input.procedureSteps.slice(0, 20),
          publicationStatus: input.publicationStatus,
          ownerId: user.uid,
          ownerName: user.displayName,
          lastReviewed: today,
          helpfulCount: 0,
          viewCount: 0,
          attachments: metas,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      return id;
    } catch (err) {
      handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, `kb_articles/${id}`);
    }
  }

  async incrementKBHelpful(article: KBArticle): Promise<void> {
    try {
      await updateDoc(doc(db, 'kb_articles', article.id), {
        helpfulCount: article.helpfulCount + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `kb_articles/${article.id}`);
    }
  }

  async incrementKBView(article: KBArticle): Promise<void> {
    try {
      await updateDoc(doc(db, 'kb_articles', article.id), {
        viewCount: article.viewCount + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `kb_articles/${article.id}`);
    }
  }

  async deleteKBArticle(articleId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'kb_articles', articleId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `kb_articles/${articleId}`);
    }
  }

  async saveSupportCategory(input: SaveCategoryInput): Promise<void> {
    const id = input.id || makeId('cat');
    try {
      if (input.id) {
        await updateDoc(doc(db, 'support_categories', id), {
          name: input.name.trim(),
          department: input.department,
          description: input.description.trim(),
          defaultAgentId: input.defaultAgentId,
          defaultAgentName: input.defaultAgentName,
          targetResponseHours: Number(input.targetResponseHours),
          isActive: input.isActive,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'support_categories', id), {
          id,
          name: input.name.trim(),
          department: input.department,
          description: input.description.trim(),
          defaultAgentId: input.defaultAgentId,
          defaultAgentName: input.defaultAgentName,
          targetResponseHours: Number(input.targetResponseHours),
          isActive: input.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `support_categories/${id}`);
    }
  }

  async deleteSupportCategory(categoryId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'support_categories', categoryId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `support_categories/${categoryId}`);
    }
  }

  async provisionUserByAdmin(input: ProvisionUserInput): Promise<UserProfile> {
    if (getSessionUser()?.role !== 'Administrator') {
      throw new Error('Only Administrator accounts can create End Employee, Support Admin, or Support Team Member accounts.');
    }
    const cleanEmail = input.email.trim().toLowerCase();
    if (input.password.length < 6) {
      throw new Error('Temporary password must be at least 6 characters.');
    }

    const credId = await emailToCredId(cleanEmail);
    const existingCred = await getDoc(doc(db, 'auth_credentials', credId));
    if (existingCred.exists()) {
      throw new Error(`An account for "${cleanEmail}" already exists.`);
    }

    const passwordHash = await postAuthHash(input.password);
    const newUid = makeId('usr');

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'auth_credentials', credId), {
        id: credId,
        uid: newUid,
        email: cleanEmail,
        passwordHash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', newUid), {
        uid: newUid,
        email: cleanEmail,
        displayName: input.displayName.trim(),
        role: input.role,
        department: input.department,
        jobTitle: input.jobTitle.trim() || input.role,
        location: input.location.trim() || 'HQ',
        avatarUrl: '',
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'agent_directory', newUid), {
        uid: newUid,
        displayName: input.displayName.trim(),
        role: input.role,
        department: input.department,
        jobTitle: input.jobTitle.trim() || input.role,
        avatarUrl: '',
        isActive: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      return {
        uid: newUid,
        email: cleanEmail,
        displayName: input.displayName.trim(),
        role: input.role,
        department: input.department,
        jobTitle: input.jobTitle.trim() || input.role,
        location: input.location.trim() || 'HQ',
        avatarUrl: '',
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${newUid}`);
    }
  }

  async updateUserByAdmin(
    targetUser: UserProfile,
    updates: Partial<Pick<UserProfile, 'displayName' | 'role' | 'department' | 'jobTitle' | 'location' | 'isActive'>>
  ): Promise<void> {
    if (getSessionUser()?.role !== 'Administrator') {
      throw new Error('Only Administrator accounts can update user roles or status.');
    }
    try {
      const batch = writeBatch(db);
      const nextDisplayName = updates.displayName ?? targetUser.displayName;
      const nextRole = updates.role ?? targetUser.role;
      const nextDepartment = updates.department ?? targetUser.department;
      const nextJobTitle = updates.jobTitle ?? targetUser.jobTitle ?? '';
      const nextLocation = updates.location ?? targetUser.location ?? '';
      const nextIsActive = updates.isActive ?? targetUser.isActive;

      batch.update(doc(db, 'users', targetUser.uid), {
        displayName: nextDisplayName,
        role: nextRole,
        department: nextDepartment,
        jobTitle: nextJobTitle,
        location: nextLocation,
        isActive: nextIsActive,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'agent_directory', targetUser.uid),
        {
          uid: targetUser.uid,
          displayName: nextDisplayName,
          role: nextRole,
          department: nextDepartment,
          jobTitle: nextJobTitle,
          avatarUrl: targetUser.avatarUrl ?? '',
          isActive: nextIsActive,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
    }
  }

  async deleteUserByAdmin(targetUser: UserProfile, actor: UserProfile): Promise<void> {
    if (getSessionUser()?.role !== 'Administrator') {
      throw new Error('Only Administrator accounts can delete user accounts.');
    }
    if (targetUser.uid === actor.uid) {
      throw new Error('You cannot delete your own active Administrator account.');
    }

    try {
      const credId = await emailToCredId(targetUser.email);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', targetUser.uid));
      batch.delete(doc(db, 'agent_directory', targetUser.uid));
      batch.delete(doc(db, 'auth_credentials', credId));
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${targetUser.uid}`);
    }
  }

  async markNotificationRead(notificationId: string): Promise<void> {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  }

  async markAllNotificationsRead(notifications: WorkflowNotification[]): Promise<void> {
    const unread = notifications.filter((n) => !n.isRead);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const n of unread.slice(0, 50)) {
        batch.update(doc(db, 'notifications', n.id), { isRead: true });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications');
    }
  }

  async fetchAttachmentBlobUrl(
    attachment: AttachmentMeta
  ): Promise<{ blobUrl: string; fileName: string; mimeType: string }> {
    const cached = blobUrlCache.get(attachment.id);
    if (cached) return cached;

    const path = `attachments/${attachment.id}`;
    try {
      const snap = await getDoc(doc(db, 'attachments', attachment.id));
      if (!snap.exists()) {
        throw new Error('Attachment payload was not found.');
      }
      const data = snap.data();
      const bytes = base64ToUint8(data.dataBase64);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: data.mimeType });
      const blobUrl = URL.createObjectURL(blob);
      const result = {
        blobUrl,
        fileName: data.fileName || attachment.fileName,
        mimeType: data.mimeType || attachment.mimeType,
      };
      blobUrlCache.set(attachment.id, result);
      return result;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  private aiAskCache = new Map<string, { expiresAt: number; data: AIAssistantResponse }>();

  private rankAndTrimKBArticles(query: string, articles: KBArticle[], maxCount = 8) {
    const tokens = Array.from(
      new Set(
        query
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2)
      )
    );

    const ranked = articles
      .map((a, index) => {
        if (tokens.length === 0) return { a, score: 0, index };
        const title = a.title.toLowerCase();
        const keys = a.keywords.join(' ').toLowerCase();
        const meta = `${a.category} ${a.department}`.toLowerCase();
        const body = `${a.content} ${a.procedureSteps.join(' ')}`.toLowerCase();
        let score = 0;
        for (const t of tokens) {
          if (title.includes(t)) score += 10;
          if (keys.includes(t)) score += 8;
          if (meta.includes(t)) score += 5;
          if (body.includes(t)) score += 2;
        }
        return { a, score, index };
      })
      .sort((x, y) => (y.score !== x.score ? y.score - x.score : x.index - y.index));

    const selected = ranked.filter((r) => r.score > 0).slice(0, maxCount);
    const finalItems = (selected.length > 0 ? selected : ranked.slice(0, Math.min(4, maxCount))).map(
      ({ a }) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        department: a.department,
        content: a.content.slice(0, 1200),
        procedureSteps: a.procedureSteps.slice(0, 8),
        keywords: a.keywords.slice(0, 10),
        updatedAt: a.updatedAt,
      })
    );
    return finalItems;
  }

  private async postAI<T>(endpoint: string, payload: unknown): Promise<T> {
    const token = getSessionToken();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `AI request failed (${res.status})`);
    }
    return data as T;
  }

  async askAIAssistant(
    question: string,
    userRole: UserRole,
    kbArticles: KBArticle[],
    categories: SupportCategory[]
  ): Promise<AIAssistantResponse> {
    const published = kbArticles.filter((a) => a.publicationStatus === 'Published');
    const trimmedKB = this.rankAndTrimKBArticles(question, published, 8);
    const kbSignature = trimmedKB.map((a) => `${a.id}:${a.updatedAt}`).join('|');
    const cacheKey = `${userRole}::${question.trim().toLowerCase()}::${kbSignature}`;
    const cached = this.aiAskCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }

    const compactCategories = categories
      .filter((c) => c.isActive)
      .map((c) => ({ name: c.name, department: c.department }));

    const result = await this.postAI<AIAssistantResponse>('/api/ai/ask', {
      question,
      userRole,
      kbArticles: trimmedKB,
      categories: compactCategories,
    });

    if (this.aiAskCache.size >= 100) {
      const oldest = this.aiAskCache.keys().next().value;
      if (oldest) this.aiAskCache.delete(oldest);
    }
    this.aiAskCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60 * 1000, data: result });
    return result;
  }

  async suggestTicketCategory(
    title: string,
    description: string,
    kbArticles: KBArticle[],
    categories: SupportCategory[]
  ): Promise<AICategorySuggestion> {
    const published = kbArticles.filter((a) => a.publicationStatus === 'Published');
    const trimmedKB = this.rankAndTrimKBArticles(`${title} ${description}`, published, 8);
    const compactCategories = categories
      .filter((c) => c.isActive)
      .map((c) => ({ id: c.id, name: c.name, department: c.department, description: c.description }));

    return this.postAI<AICategorySuggestion>('/api/ai/suggest-category', {
      title,
      description,
      kbArticles: trimmedKB,
      categories: compactCategories,
    });
  }

  async summarizeTicket(ticket: Ticket, comments: TicketComment[]): Promise<TicketAISummary> {
    return this.postAI<TicketAISummary>('/api/ai/summarize-ticket', {
      ticketNumber: ticket.ticketNumber,
      title: ticket.title,
      description: ticket.description,
      status: ticket.status,
      priority: ticket.priority,
      resolution: ticket.resolution,
      comments,
    });
  }

  async draftAgentReply(
    ticket: Ticket,
    comments: TicketComment[],
    kbArticles: KBArticle[]
  ): Promise<AIDraftReplyResponse> {
    const published = kbArticles.filter((a) => a.publicationStatus === 'Published');
    const trimmedKB = this.rankAndTrimKBArticles(`${ticket.title} ${ticket.description}`, published, 6);
    return this.postAI<AIDraftReplyResponse>('/api/ai/draft-reply', {
      ticketNumber: ticket.ticketNumber,
      title: ticket.title,
      description: ticket.description,
      requesterName: ticket.requesterName,
      comments,
      kbArticles: trimmedKB,
    });
  }
}

export const smartDeskService = new FirestoreSmartDeskService();
