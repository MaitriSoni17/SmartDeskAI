export type UserRole =
  | 'End Employee'
  | 'Support Team Member'
  | 'Support Admin'
  | 'Administrator';

export function normalizeUserRole(raw: unknown): UserRole {
  if (raw === 'Administrator') return 'Administrator';
  if (raw === 'Support Admin' || raw === 'IT Admin') return 'Support Admin';
  if (raw === 'Support Team Member' || raw === 'IT Team Member') return 'Support Team Member';
  return 'End Employee';
}

export type SupportDepartment = 'IT' | 'HR' | 'Administration';

export type UserDepartment =
  | 'IT'
  | 'HR'
  | 'Administration'
  | 'Engineering'
  | 'Finance'
  | 'Operations';

export type TicketPriority = 'Critical' | 'High' | 'Medium' | 'Low';

export type TicketStatus =
  | 'New'
  | 'In Progress'
  | 'Waiting on Employee'
  | 'Resolved'
  | 'Closed';

export type PublicationStatus = 'Published' | 'Draft' | 'Archived';

export type AllowedAttachmentMime =
  | 'application/pdf'
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/svg+xml';

export interface AttachmentMeta {
  id: string;
  fileName: string;
  mimeType: AllowedAttachmentMime;
  sizeBytes: number;
  uploadedBy?: string;
  uploadedAt?: string;
}

export interface AttachmentPayload {
  id: string;
  scopeType: 'ticket' | 'kb';
  parentId: string;
  department: string;
  ownerId: string;
  assignedToId?: string;
  fileName: string;
  mimeType: AllowedAttachmentMime;
  sizeBytes: number;
  dataBase64: string;
  createdAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  department: UserDepartment;
  jobTitle?: string;
  location?: string;
  avatarUrl?: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AgentDirectoryEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  department: UserDepartment;
  jobTitle?: string;
  avatarUrl?: string;
  isActive: boolean;
  updatedAt?: string;
}

export interface SupportCategory {
  id: string;
  name: string;
  department: SupportDepartment;
  description: string;
  defaultAgentId: string;
  defaultAgentName: string;
  targetResponseHours: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface KBArticle {
  id: string;
  title: string;
  category: string;
  department: SupportDepartment;
  content: string;
  linkUrl?: string;
  keywords: string[];
  procedureSteps: string[];
  publicationStatus: PublicationStatus;
  ownerId: string;
  ownerName: string;
  lastReviewed: string;
  helpfulCount: number;
  viewCount: number;
  attachments: AttachmentMeta[];
  createdAt?: string;
  updatedAt?: string;
}

export interface TicketAISummary {
  summary: string;
  keyIssue: string;
  actionsTaken: string;
  nextStep: string;
  generatedAt: string;
}

export interface Ticket {
  id: string;
  ticketNumber: string;
  title: string;
  description: string;
  category: string;
  department: SupportDepartment;
  priority: TicketPriority;
  status: TicketStatus;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  assignedToId: string;
  assignedToName: string;
  created: string;
  updatedAt: string;
  closedOn?: string | null;
  displayDate?: string;
  resolvedDate?: string | null;
  resolution: string;
  aiSummary?: TicketAISummary | null;
  workflowLog: string[];
  attachments: AttachmentMeta[];
}

export interface TicketComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  body: string;
  isInternalNote: boolean;
  createdAt: string;
}

export interface TicketHistoryEntry {
  id: string;
  ticketId: string;
  ticketLookup: string;
  action: string;
  oldValue: string;
  newValue: string;
  changedById: string;
  changedBy: string;
  changedOn: string;
}

export type NotificationType =
  | 'ticket_created'
  | 'ticket_assigned'
  | 'status_changed'
  | 'comment_added'
  | 'escalated'
  | 'kb_published';

export interface WorkflowNotification {
  id: string;
  recipientId: string;
  ticketId?: string;
  ticketNumber?: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  createdAt: string;
}

export interface AIAssistantResponse {
  answer: string;
  confidence: 'High' | 'Medium' | 'Low';
  citedArticles: Array<{
    id: string;
    title: string;
    category: string;
  }>;
  needsTicket: boolean;
  ticketDraft: {
    title: string;
    description: string;
    category: string;
    department: SupportDepartment;
    priority: TicketPriority;
  };
}

export interface AICategorySuggestion {
  suggestedCategory: string;
  suggestedDepartment: SupportDepartment;
  suggestedPriority: TicketPriority;
  reasoning: string;
  deflectionArticles: Array<{
    id: string;
    title: string;
    relevanceNote: string;
  }>;
}

export interface AIDraftReplyResponse {
  draftReply: string;
  referencedArticles: Array<{
    id: string;
    title: string;
  }>;
}

export interface DemoPersona {
  key: string;
  role: UserRole;
  displayName: string;
  email: string;
  password: string;
  department: UserDepartment;
  jobTitle: string;
  location: string;
  avatarUrl: string;
  scopeSummary: string;
}

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    key: 'end_employee',
    role: 'End Employee',
    displayName: 'Maya Chen',
    email: 'maya.chen@smartdesk.demo',
    password: 'SmartDesk#2026',
    department: 'Engineering',
    jobTitle: 'Product Operations Analyst',
    location: 'Seattle, WA',
    avatarUrl: '/src/assets/images/avatar_maya_employee_1797579327354.jpg',
    scopeSummary: 'Tracks own submitted tickets, attaches files, reopens resolved items, and reads Published KB guides.',
  },
  {
    key: 'it_team_member',
    role: 'Support Team Member',
    displayName: 'Alex Rivera',
    email: 'alex.rivera@smartdesk.demo',
    password: 'SmartDesk#2026',
    department: 'IT',
    jobTitle: 'Systems Support Specialist',
    location: 'Austin, TX',
    avatarUrl: '/src/assets/images/avatar_alex_it_member_1797579328114.jpg',
    scopeSummary: 'Works assigned support tickets, posts internal support notes, uses AI summaries/drafts, and authors Draft KB articles.',
  },
  {
    key: 'it_admin',
    role: 'Support Admin',
    displayName: 'Jordan Patel',
    email: 'jordan.patel@smartdesk.demo',
    password: 'SmartDesk#2026',
    department: 'IT',
    jobTitle: 'Support Operations Lead',
    location: 'Chicago, IL',
    avatarUrl: '/src/assets/images/avatar_jordan_it_admin_1797579329356.jpg',
    scopeSummary: 'Manages IT queue and assigned tickets, assigns Support Team Members, escalates to Critical, and publishes IT KB guides.',
  },
  {
    key: 'administrator',
    role: 'Administrator',
    displayName: 'Elena Vance',
    email: 'elena.vance@smartdesk.demo',
    password: 'SmartDesk#2026',
    department: 'Administration',
    jobTitle: 'Enterprise Platform Administrator',
    location: 'Redmond, WA',
    avatarUrl: '/src/assets/images/avatar_elena_administrator_1797579330079.jpg',
    scopeSummary: 'Cross-department oversight (IT, HR, Admin), user provisioning, category routing, and Ticket History audit.',
  },
];
