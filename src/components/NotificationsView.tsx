import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { Ticket, WorkflowNotification } from '../models/types';
import { smartDeskService } from '../services/FirestoreSmartDeskService';

interface NotificationsViewProps {
  notifications: WorkflowNotification[];
  tickets: Ticket[];
  onOpenTicket: (ticket: Ticket) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  tickets,
  onOpenTicket,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const visible = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications),
    [notifications, filter]
  );

  const handleOpenNotification = async (n: WorkflowNotification) => {
    setOpenError(null);
    if (!n.isRead) {
      await smartDeskService.markNotificationRead(n.id).catch(() => undefined);
    }
    if (!n.ticketId) return;

    const matched =
      tickets.find((t) => t.id === n.ticketId) ||
      tickets.find((t) => t.ticketNumber === n.ticketNumber);
    if (matched) {
      onOpenTicket(matched);
      return;
    }

    setOpeningId(n.id);
    try {
      const fetched = await smartDeskService.getTicketById(n.ticketId);
      if (fetched) {
        onOpenTicket(fetched);
      } else {
        setOpenError(`Ticket ${n.ticketNumber || n.ticketId} could not be found.`);
      }
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : 'Unable to open the linked ticket.');
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Workflow Notifications
          </h1>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {unreadCount} unread · {notifications.length} total
          </p>
        </div>

        <button
          type="button"
          disabled={unreadCount === 0}
          onClick={() => smartDeskService.markAllNotificationsRead(notifications)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 self-start sm:self-auto"
        >
          <CheckCheck className="w-4 h-4 text-[#0F6CBD]" />
          Mark All Read
        </button>
      </div>

      {openError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
          {openError}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex items-center gap-1 w-fit">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            filter === 'all' ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All ({notifications.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            filter === 'unread' ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Unread ({unreadCount})
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
        {visible.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Bell className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-900">No alerts to show</p>
            <p className="text-xs text-slate-500">
              Ticket assignments, status updates, and new replies appear here in real time.
            </p>
          </div>
        ) : (
          visible.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                n.isRead ? 'bg-white' : 'bg-slate-50/90'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className={n.isRead ? 'font-medium text-slate-800' : 'font-semibold text-slate-900'}>
                    {n.title}
                  </span>
                  {!n.isRead && (
                    <span className="text-[11px] font-semibold text-[#0F6CBD]">· Unread</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                <p className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
                  {n.createdAt.slice(0, 16).replace('T', ' ')}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => smartDeskService.markNotificationRead(n.id)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    Mark Read
                  </button>
                )}
                {n.ticketId && (
                  <button
                    type="button"
                    disabled={openingId === n.id}
                    onClick={() => handleOpenNotification(n)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F6CBD] rounded-md hover:bg-[#0c5aa0] disabled:opacity-60"
                  >
                    {openingId === n.id ? 'Opening...' : `Open ${n.ticketNumber || 'Ticket'}`}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
