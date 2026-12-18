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
import { signOutSmartDesk } from './services/authService';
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

function SmartDeskApp() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<NavView>('dashboard');

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [kbArticles, setKbArticles] = useState<KBArticle[]>([]);
  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [directory, setDirectory] = useState<AgentDirectoryEntry[]>([]);
  const [notifications, setNotifications] = useState<WorkflowNotification[]>([]);
  const [ticketHistory, setTicketHistory] = useState<TicketHistoryEntry[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [fallbackTicket, setFallbackTicket] = useState<Ticket | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [ticketPrefill, setTicketPrefill] = useState<TicketDraftPrefill | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<PreviewAsset | null>(null);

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

  const handleOpenArticle = (article: KBArticle) => {
    setSelectedArticleId(article.id);
    setActiveView('kb');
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
    setActiveView('dashboard');
    setAiOpen(false);
  };

  if (!currentUser) {
    return <AuthWorkspace onAuthenticated={(user) => setCurrentUser(user)} />;
  }

  return (
    <AppShell
      user={currentUser}
      activeView={activeView}
      unreadNotifications={unreadCount}
      onNavigate={(view) => setActiveView(view)}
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
          onNavigate={(v) => setActiveView(v)}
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
          onSelectArticleId={setSelectedArticleId}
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
        onCreated={() => setActiveView('tickets')}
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
