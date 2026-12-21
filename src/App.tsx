import { useEffect, useMemo, useState } from 'react';
import type {
  AgentDirectoryEntry,
  KBArticle,
  SupportCategory,
  Ticket,
  TicketHistoryEntry,
  UserProfile,
  WorkflowNotification,
} from './models/types';
import { smartDeskService } from './services/FirestoreSmartDeskService';
import { restoreSessionSmartDesk, signOutSmartDesk } from './services/authService';
import { getStoredSession } from './firebase/firebaseClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthWorkspace } from './components/AuthWorkspace';
import { AppShell, type NavView } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { TicketsView } from './components/TicketsView';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { NotificationsView } from './components/NotificationsView';
import { GovernanceView } from './components/GovernanceView';
import { TicketCreateModal, type TicketDraftPrefill } from './components/TicketCreateModal';
import { TicketDetailDrawer } from './components/TicketDetailDrawer';
import { AIAssistantPopup } from './components/AIAssistantPopup';
import { AttachmentPreviewModal, type PreviewAsset } from './components/AttachmentPreviewModal';

const VIEW_STORAGE_KEY = 'smartdesk_active_view';
const ARTICLE_STORAGE_KEY = 'smartdesk_selected_article';
const VALID_VIEWS: NavView[] = ['dashboard', 'tickets', 'kb', 'notifications', 'governance'];

function parseHashLocation(): { view: NavView | null; articleId: string | null } {
  if (typeof window === 'undefined') return { view: null, articleId: null };
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { view: null, articleId: null };
  const [viewPart, articlePart] = raw.split('/');
  const view = VALID_VIEWS.includes(viewPart as NavView) ? (viewPart as NavView) : null;
  const articleId = view === 'kb' && articlePart ? decodeURIComponent(articlePart) : null;
  return { view, articleId };
}

function readInitialView(): NavView {
  const fromHash = parseHashLocation().view;
  if (fromHash) return fromHash;
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
      if (saved && VALID_VIEWS.includes(saved as NavView)) {
        return saved as NavView;
      }
    } catch {
      // ignore storage errors
    }
  }
  return 'dashboard';
}

function readInitialArticleId(): string | null {
  const fromHash = parseHashLocation();
  if (fromHash.view === 'kb' && fromHash.articleId) {
    return fromHash.articleId;
  }
  if (typeof window !== 'undefined') {
    try {
      return window.localStorage.getItem(ARTICLE_STORAGE_KEY) || null;
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

function persistViewLocation(view: NavView, articleId: string | null = null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, view);
    if (view === 'kb' && articleId) {
      window.localStorage.setItem(ARTICLE_STORAGE_KEY, articleId);
    } else if (view !== 'kb' || !articleId) {
      window.localStorage.removeItem(ARTICLE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }

  const nextHash = view === 'kb' && articleId ? `#kb/${encodeURIComponent(articleId)}` : `#${view}`;
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, '', nextHash);
  }
}

function scrollPageToTop(): void {
  if (typeof window === 'undefined') return;
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

function SmartDeskApp() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(() => Boolean(getStoredSession()));
  const [activeView, setActiveView] = useState<NavView>(() => readInitialView());

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [kbArticles, setKbArticles] = useState<KBArticle[]>([]);
  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [directory, setDirectory] = useState<AgentDirectoryEntry[]>([]);
  const [notifications, setNotifications] = useState<WorkflowNotification[]>([]);
  const [ticketHistory, setTicketHistory] = useState<TicketHistoryEntry[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [fallbackTicket, setFallbackTicket] = useState<Ticket | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(() => readInitialArticleId());
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [ticketPrefill, setTicketPrefill] = useState<TicketDraftPrefill | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<PreviewAsset | null>(null);

  useEffect(() => {
    let active = true;
    if (!getStoredSession()) {
      setAuthChecking(false);
      return;
    }

    restoreSessionSmartDesk()
      .then((profile) => {
        if (!active) return;
        if (profile) {
          setCurrentUser(profile);
          setActiveView((prev) => {
            const safeView = prev === 'governance' && profile.role !== 'Administrator' ? 'dashboard' : prev;
            persistViewLocation(safeView, safeView === 'kb' ? readInitialArticleId() : null);
            return safeView;
          });
        }
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashLocation();
      if (!parsed.view) return;
      const safeView =
        parsed.view === 'governance' && currentUser && currentUser.role !== 'Administrator'
          ? 'dashboard'
          : parsed.view;
      setActiveView(safeView);
      if (safeView === 'kb') {
        setSelectedArticleId(parsed.articleId);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser || authChecking) return;
    scrollPageToTop();
  }, [activeView, selectedArticleId, currentUser, authChecking]);

  useEffect(() => {
    if (!currentUser) {
      setTickets([]);
      setKbArticles([]);
      setCategories([]);
      setDirectory([]);
      setNotifications([]);
      setTicketHistory([]);
      setUsersList([]);
      return;
    }

    const unsubTickets = smartDeskService.subscribeTickets(currentUser, setTickets);
    const unsubKB = smartDeskService.subscribeKBArticles(currentUser, setKbArticles);
    const unsubCats = smartDeskService.subscribeCategories(currentUser, setCategories);
    const unsubDir = smartDeskService.subscribeDirectory(setDirectory);
    const unsubNotifs = smartDeskService.subscribeNotifications(currentUser.uid, setNotifications);
    const unsubHistory = smartDeskService.subscribeTicketHistory(currentUser, setTicketHistory);
    const unsubUsers = smartDeskService.subscribeAllUsers(currentUser, setUsersList);

    return () => {
      unsubTickets();
      unsubKB();
      unsubCats();
      unsubDir();
      unsubNotifs();
      unsubHistory();
      unsubUsers();
    };
  }, [currentUser]);

  const selectedTicket = useMemo(() => {
    if (!selectedTicketId) return null;
    return (
      tickets.find((t) => t.id === selectedTicketId) ??
      (fallbackTicket?.id === selectedTicketId ? fallbackTicket : null)
    );
  }, [tickets, selectedTicketId, fallbackTicket]);

  const handleOpenTicket = (ticket: Ticket) => {
    setFallbackTicket(ticket);
    setSelectedTicketId(ticket.id);
  };

  const handleOpenNotification = async (n: WorkflowNotification) => {
    if (!n.isRead) {
      await smartDeskService.markNotificationRead(n.id).catch(() => undefined);
    }
    if (!n.ticketId) return;
    const matched =
      tickets.find((t) => t.id === n.ticketId) ||
      tickets.find((t) => t.ticketNumber === n.ticketNumber);
    if (matched) {
      handleOpenTicket(matched);
      return;
    }
    const fetched = await smartDeskService.getTicketById(n.ticketId).catch(() => null);
    if (fetched) {
      handleOpenTicket(fetched);
    }
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const handleOpenNewTicket = (prefill: TicketDraftPrefill | null = null) => {
    setTicketPrefill(prefill);
    setCreateModalOpen(true);
  };

  const handleNavigate = (view: NavView, articleId: string | null = null) => {
    const safeView =
      view === 'governance' && currentUser && currentUser.role !== 'Administrator'
        ? 'dashboard'
        : view;
    setActiveView(safeView);
    if (safeView === 'kb') {
      setSelectedArticleId(articleId);
      persistViewLocation('kb', articleId);
    } else {
      persistViewLocation(safeView, null);
    }
    scrollPageToTop();
  };

  const handleSelectArticleId = (articleId: string | null) => {
    setSelectedArticleId(articleId);
    persistViewLocation('kb', articleId);
    if (articleId) {
      scrollPageToTop();
    }
  };

  const handleOpenArticle = (article: KBArticle) => {
    handleNavigate('kb', article.id);
    setAiOpen(false);
  };

  const handleQuickAskAI = (question: string) => {
    setAiPrompt(question);
    setAiOpen(true);
  };

  const handleSignOut = async () => {
    await signOutSmartDesk();
    setCurrentUser(null);
    setSelectedTicketId(null);
    setFallbackTicket(null);
    setSelectedArticleId(null);
    setActiveView('dashboard');
    setAiOpen(false);
    try {
      window.localStorage.removeItem(VIEW_STORAGE_KEY);
      window.localStorage.removeItem(ARTICLE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div className="w-8 h-8 border-2 border-slate-200 border-t-[#0F6CBD] rounded-full animate-spin" />
          <p className="text-sm font-medium">Restoring your workspace...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthWorkspace
        onAuthenticated={(user) => {
          setCurrentUser(user);
          const initialView = readInitialView();
          const safeView =
            initialView === 'governance' && user.role !== 'Administrator' ? 'dashboard' : initialView;
          const initialArticle = safeView === 'kb' ? readInitialArticleId() : null;
          setActiveView(safeView);
          setSelectedArticleId(initialArticle);
          persistViewLocation(safeView, initialArticle);
          scrollPageToTop();
        }}
      />
    );
  }

  return (
    <AppShell
      user={currentUser}
      activeView={activeView}
      unreadNotifications={unreadCount}
      onNavigate={(view) => handleNavigate(view)}
      onSignOut={handleSignOut}
    >
      {activeView === 'dashboard' && (
        <DashboardView
          user={currentUser}
          tickets={tickets}
          kbArticles={kbArticles}
          categories={categories}
          directory={directory}
          notifications={notifications}
          onOpenNewTicket={() => handleOpenNewTicket(null)}
          onSelectTicket={handleOpenTicket}
          onOpenArticle={handleOpenArticle}
          onNavigate={(v) => handleNavigate(v)}
          onQuickAskAI={handleQuickAskAI}
          onPickUpTicket={async (t) => {
            await smartDeskService.updateTicket(
              t,
              { assignedToId: currentUser.uid, assignedToName: currentUser.displayName, status: 'In Progress' },
              currentUser
            );
          }}
          onAssignTicket={async (t, agent) => {
            await smartDeskService.updateTicket(
              t,
              { assignedToId: agent.uid, assignedToName: agent.displayName },
              currentUser
            );
          }}
          onOpenNotification={handleOpenNotification}
        />
      )}

      {activeView === 'tickets' && (
        <TicketsView
          user={currentUser}
          tickets={tickets}
          categories={categories}
          onOpenNewTicket={() => handleOpenNewTicket(null)}
          onSelectTicket={handleOpenTicket}
        />
      )}

      {activeView === 'kb' && (
        <KnowledgeBaseView
          user={currentUser}
          articles={kbArticles}
          categories={categories}
          selectedArticleId={selectedArticleId}
          onSelectArticleId={handleSelectArticleId}
          onOpenTicketFromKB={(prefill) => handleOpenNewTicket(prefill)}
          onPreviewAttachment={(asset) => setPreviewAsset(asset)}
        />
      )}

      {activeView === 'notifications' && (
        <NotificationsView
          notifications={notifications}
          tickets={tickets}
          onOpenTicket={handleOpenTicket}
        />
      )}

      {activeView === 'governance' && (
        <GovernanceView
          user={currentUser}
          usersList={usersList}
          directory={directory}
          categories={categories}
          ticketHistory={ticketHistory}
        />
      )}

      <TicketCreateModal
        isOpen={createModalOpen}
        prefill={ticketPrefill}
        user={currentUser}
        categories={categories}
        directory={directory}
        kbArticles={kbArticles}
        onClose={() => setCreateModalOpen(false)}
        onCreated={() => handleNavigate('tickets')}
        onOpenArticle={handleOpenArticle}
      />

      <TicketDetailDrawer
        ticket={selectedTicket}
        user={currentUser}
        directory={directory}
        kbArticles={kbArticles}
        ticketHistory={ticketHistory}
        onClose={() => {
          setSelectedTicketId(null);
          setFallbackTicket(null);
        }}
        onPreviewAttachment={(asset) => setPreviewAsset(asset)}
      />

      <AIAssistantPopup
        isOpen={aiOpen}
        initialPrompt={aiPrompt}
        user={currentUser}
        kbArticles={kbArticles}
        categories={categories}
        onToggle={setAiOpen}
        onClearInitialPrompt={() => setAiPrompt(null)}
        onOpenArticle={handleOpenArticle}
        onCreateTicketFromAI={(prefill) => {
          setAiOpen(false);
          handleOpenNewTicket(prefill);
        }}
      />

      <AttachmentPreviewModal asset={previewAsset} onClose={() => setPreviewAsset(null)} />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SmartDeskApp />
    </ErrorBoundary>
  );
}
