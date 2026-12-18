import type {
  AgentDirectoryEntry,
  AIAssistantResponse,
  AICategorySuggestion,
  AIDraftReplyResponse,
  AttachmentMeta,
  KBArticle,
  PublicationStatus,
  SupportCategory,
  SupportDepartment,
  Ticket,
  TicketAISummary,
  TicketComment,
  TicketHistoryEntry,
  TicketPriority,
  TicketStatus,
  UserDepartment,
  UserProfile,
  UserRole,
  WorkflowNotification,
} from '../models/types';

export interface CreateTicketInput {
  title: string;
  description: string;
  category: string;
  department: SupportDepartment;
  priority: TicketPriority;
  files?: File[];
}

export interface UpdateTicketInput {
  status?: TicketStatus;
  priority?: TicketPriority;
  category?: string;
  department?: SupportDepartment;
  assignedToId?: string;
  assignedToName?: string;
  resolution?: string;
  aiSummary?: TicketAISummary | null;
  files?: File[];
}

export interface SaveKBArticleInput {
  id?: string;
  title: string;
  category: string;
  department: SupportDepartment;
  content: string;
  linkUrl?: string;
  keywords: string[];
  procedureSteps: string[];
  publicationStatus: PublicationStatus;
  files?: File[];
}

export interface ProvisionUserInput {
  displayName: string;
  email: string;
  password: string;
  role: UserRole;
  department: UserDepartment;
  jobTitle: string;
  location: string;
}

export interface SaveCategoryInput {
  id?: string;
  name: string;
  department: SupportDepartment;
  description: string;
  defaultAgentId: string;
  defaultAgentName: string;
  targetResponseHours: number;
  isActive: boolean;
}

export interface ISmartDeskDataService {
  // Subscriptions
  subscribeTickets(
    user: UserProfile,
    onData: (tickets: Ticket[]) => void,
    onError?: (err: Error) => void
  ): () => void;

  subscribeTicketComments(
    ticket: Ticket,
    user: UserProfile,
    onData: (comments: TicketComment[]) => void,
    onError?: (err: Error) => void
  ): () => void;

  subscribeKBArticles(
    user: UserProfile,
    onData: (articles: KBArticle[]) => void,
    onError?: (err: Error) => void
  ): () => void;

  subscribeCategories(
    user: UserProfile,
    onData: (categories: SupportCategory[]) => void,
    onError?: (err: Error) => void
  ): () => void;

  subscribeDirectory(
    onData: (entries: AgentDirectoryEntry[]) => void,
    onError?: (err: Error) => void
  ): () => void;

  subscribeNotifications(
    userId: string,
    onData: (notifications: WorkflowNotification[]) => void,
    onError?: (err: Error) => void
  ): () => void;

  subscribeTicketHistory(
    user: UserProfile,
    onData: (entries: TicketHistoryEntry[]) => void,
    onError?: (err: Error) => void
  ): () => void;

  subscribeAllUsers(
    user: UserProfile,
    onData: (users: UserProfile[]) => void,
    onError?: (err: Error) => void
  ): () => void;

  // Queries & Mutations
  getTicketById(ticketId: string): Promise<Ticket | null>;
  createTicket(
    input: CreateTicketInput,
    user: UserProfile,
    categories: SupportCategory[],
    directory?: AgentDirectoryEntry[]
  ): Promise<Ticket>;
  updateTicket(
    ticket: Ticket,
    updates: UpdateTicketInput,
    user: UserProfile
  ): Promise<void>;
  reopenTicket(ticket: Ticket, user: UserProfile): Promise<void>;
  addTicketComment(
    ticket: Ticket,
    body: string,
    isInternalNote: boolean,
    user: UserProfile
  ): Promise<void>;

  saveKBArticle(input: SaveKBArticleInput, existing: KBArticle | null, user: UserProfile): Promise<string>;
  incrementKBHelpful(article: KBArticle): Promise<void>;
  incrementKBView(article: KBArticle): Promise<void>;
  deleteKBArticle(articleId: string): Promise<void>;

  saveSupportCategory(input: SaveCategoryInput): Promise<void>;
  deleteSupportCategory(categoryId: string): Promise<void>;

  provisionUserByAdmin(input: ProvisionUserInput): Promise<UserProfile>;
  updateUserByAdmin(
    targetUser: UserProfile,
    updates: Partial<Pick<UserProfile, 'displayName' | 'role' | 'department' | 'jobTitle' | 'location' | 'isActive'>>
  ): Promise<void>;
  deleteUserByAdmin(targetUser: UserProfile, actor: UserProfile): Promise<void>;

  markNotificationRead(notificationId: string): Promise<void>;
  markAllNotificationsRead(notifications: WorkflowNotification[]): Promise<void>;

  // Attachment retrieval
  fetchAttachmentBlobUrl(attachment: AttachmentMeta): Promise<{ blobUrl: string; fileName: string; mimeType: string }>;

  // Gemini AI Endpoints
  askAIAssistant(
    question: string,
    userRole: UserRole,
    kbArticles: KBArticle[],
    categories: SupportCategory[]
  ): Promise<AIAssistantResponse>;

  suggestTicketCategory(
    title: string,
    description: string,
    kbArticles: KBArticle[],
    categories: SupportCategory[]
  ): Promise<AICategorySuggestion>;

  summarizeTicket(ticket: Ticket, comments: TicketComment[]): Promise<TicketAISummary>;

  draftAgentReply(
    ticket: Ticket,
    comments: TicketComment[],
    kbArticles: KBArticle[]
  ): Promise<AIDraftReplyResponse>;
}
