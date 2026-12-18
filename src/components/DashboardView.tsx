import React, { useMemo } from 'react';
import { ArrowUpRight, Plus, Search } from 'lucide-react';
import type {
  AgentDirectoryEntry,
  KBArticle,
  SupportCategory,
  SupportDepartment,
  Ticket,
  UserProfile,
  WorkflowNotification,
} from '../models/types';

interface DashboardViewProps {
  user: UserProfile;
  tickets: Ticket[];
  kbArticles: KBArticle[];
  categories: SupportCategory[];
  directory: AgentDirectoryEntry[];
  notifications: WorkflowNotification[];
  onOpenNewTicket: () => void;
  onSelectTicket: (ticket: Ticket) => void;
  onOpenArticle: (article: KBArticle) => void;
  onNavigate: (view: 'tickets' | 'kb' | 'notifications' | 'governance') => void;
  onQuickAskAI: (question: string) => void;
  onPickUpTicket: (ticket: Ticket) => Promise<void>;
  onAssignTicket: (ticket: Ticket, agent: AgentDirectoryEntry) => Promise<void>;
  onOpenNotification: (notification: WorkflowNotification) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  tickets,
  kbArticles,
  categories,
  directory,
  notifications,
  onOpenNewTicket,
  onSelectTicket,
  onOpenArticle,
  onNavigate,
  onQuickAskAI,
  onPickUpTicket,
  onAssignTicket,
  onOpenNotification,
}) => {
  const [aiQuery, setAiQuery] = React.useState('');

  const isSupportRole = user.role !== 'End Employee';
  const canAssign = user.role === 'Support Admin' || user.role === 'Administrator';

  const openStatuses = useMemo(() => new Set(['New', 'In Progress', 'Waiting on Employee']), []);

  const kpis = useMemo(() => {
    const open = tickets.filter((t) => openStatuses.has(t.status)).length;
    const criticalHigh = tickets.filter(
      (t) => openStatuses.has(t.status) && (t.priority === 'Critical' || t.priority === 'High')
    ).length;
    const waiting = tickets.filter((t) => t.status === 'Waiting on Employee').length;
    const resolved = tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length;
    return { open, criticalHigh, waiting, resolved };
  }, [tickets, openStatuses]);

  const statusCounts = useMemo(() => {
    const order = ['New', 'In Progress', 'Waiting on Employee', 'Resolved', 'Closed'] as const;
    return order.map((s) => ({
      label: s,
      count: tickets.filter((t) => t.status === s).length,
    }));
  }, [tickets]);

  const priorityCounts = useMemo(() => {
    const order = ['Critical', 'High', 'Medium', 'Low'] as const;
    return order.map((p) => ({
      label: p,
      count: tickets.filter((t) => openStatuses.has(t.status) && t.priority === p).length,
    }));
  }, [tickets, openStatuses]);

  // 7-day Opened vs Resolved bar data
  const sevenDayData = useMemo(() => {
    const days: Array<{ iso: string; label: string; opened: number; resolved: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const opened = tickets.filter((t) => (t.displayDate || t.created.slice(0, 10)) === iso).length;
      const resolved = tickets.filter((t) => t.resolvedDate === iso).length;
      days.push({ iso, label, opened, resolved });
    }
    return days;
  }, [tickets]);

  const maxDayVal = Math.max(1, ...sevenDayData.flatMap((d) => [d.opened, d.resolved]));

  // Priority watchlist (top 5 open tickets ordered by Critical -> High -> Medium -> Low)
  const priorityWatchlist = useMemo(() => {
    const weight: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
    return tickets
      .filter((t) => openStatuses.has(t.status))
      .sort((a, b) => (weight[a.priority] ?? 9) - (weight[b.priority] ?? 9))
      .slice(0, 5);
  }, [tickets, openStatuses]);

  // Assignable agents per ticket department (Support Admin -> Support Team Members in that dept; Administrator -> Support Team Members or Support Admins in that dept)
  const getAssignableAgents = React.useCallback(
    (ticketDepartment: SupportDepartment) =>
      directory.filter((d) => {
        if (!d.isActive || d.department !== ticketDepartment) return false;
        if (user.role === 'Support Admin') {
          return d.role === 'Support Team Member';
        }
        return d.role === 'Support Team Member' || d.role === 'Support Admin';
      }),
    [directory, user.role]
  );

  // Team Workload for Support Admin (scoped to own department) & Administrator (all support departments)
  const teamWorkload = useMemo(() => {
    const itRoster = directory.filter((d) => {
      if (!d.isActive) return false;
      if (d.role !== 'Support Team Member' && d.role !== 'Support Admin') return false;
      if (user.role === 'Support Admin') {
        return d.department === user.department;
      }
      return true;
    });
    return itRoster.map((agent) => {
      const assigned = tickets.filter((t) => t.assignedToId === agent.uid && openStatuses.has(t.status));
      const critical = assigned.filter((t) => t.priority === 'Critical' || t.priority === 'High').length;
      const resolved = tickets.filter(
        (t) => t.assignedToId === agent.uid && (t.status === 'Resolved' || t.status === 'Closed')
      ).length;
      return {
        agent,
        openCount: assigned.length,
        criticalCount: critical,
        resolvedCount: resolved,
      };
    });
  }, [directory, tickets, openStatuses, user.role, user.department]);

  // Department & Category counts
  const categoryBreakdown = useMemo(() => {
    return categories.slice(0, 6).map((cat) => ({
      id: cat.id,
      name: cat.name,
      department: cat.department,
      total: tickets.filter((t) => t.category === cat.name).length,
      open: tickets.filter((t) => t.category === cat.name && openStatuses.has(t.status)).length,
    }));
  }, [categories, tickets, openStatuses]);

  const topGuides = useMemo(
    () =>
      kbArticles
        .filter((a) => a.publicationStatus === 'Published')
        .sort((a, b) => b.helpfulCount - a.helpfulCount)
        .slice(0, 4),
    [kbArticles]
  );

  const recentAlerts = notifications.slice(0, 4);

  const handleQuickAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim()) return;
    onQuickAskAI(aiQuery.trim());
    setAiQuery('');
  };

  const maxStatus = Math.max(1, ...statusCounts.map((s) => s.count));
  const maxPriority = Math.max(1, ...priorityCounts.map((p) => p.count));

  return (
    <div className="space-y-6">
      {/* Header + Quick Ask AI + New Ticket */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Operations Overview</h1>
          <p className="text-xs text-slate-500 mt-1">
            <span>{user.displayName}</span>
            <span aria-hidden="true"> · </span>
            <span>{user.role}</span>
            <span aria-hidden="true"> · </span>
            <span>{user.department}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <form onSubmit={handleQuickAskSubmit} className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={aiQuery}
              onChange={(e) => setAiQuery(e.target.value)}
              placeholder="Ask AI a support question..."
              className="w-64 sm:w-72 pl-9 pr-20 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
            />
            <button
              type="submit"
              className="absolute right-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#0F6CBD] hover:bg-slate-100 rounded transition-colors whitespace-nowrap"
            >
              Ask AI
            </button>
          </form>

          <button
            type="button"
            onClick={onOpenNewTicket}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Ticket
          </button>
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Open Tickets</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {kpis.open}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Active queue</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Critical &amp; High</p>
          <p className="mt-2 text-2xl font-semibold text-red-600 font-mono tabular-nums">
            {kpis.criticalHigh}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Priority open</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Waiting Reply</p>
          <p className="mt-2 text-2xl font-semibold text-amber-600 font-mono tabular-nums">
            {kpis.waiting}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Needs employee</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Resolved</p>
          <p className="mt-2 text-2xl font-semibold text-emerald-600 font-mono tabular-nums">
            {kpis.resolved}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Resolved &amp; closed</p>
        </div>
      </div>

      {/* Numeric Bars + 7-Day Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`${isSupportRole ? 'lg:col-span-4' : 'lg:col-span-6'} bg-white border border-slate-200 rounded-lg p-5`}>
          <h2 className="text-sm font-semibold text-slate-900">By Status</h2>
          <div className="mt-4 space-y-3">
            {statusCounts.map((row) => (
              <div key={row.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700">{row.label}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">{row.count}</span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F6CBD] rounded-full"
                    style={{ width: `${Math.round((row.count / maxStatus) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={`${isSupportRole ? 'lg:col-span-3' : 'lg:col-span-6'} bg-white border border-slate-200 rounded-lg p-5`}>
          <h2 className="text-sm font-semibold text-slate-900">Open Priority</h2>
          <div className="mt-4 space-y-3">
            {priorityCounts.map((row) => {
              const barColor =
                row.label === 'Critical'
                  ? 'bg-red-600'
                  : row.label === 'High'
                    ? 'bg-amber-500'
                    : row.label === 'Medium'
                      ? 'bg-[#0F6CBD]'
                      : 'bg-slate-400';
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700">{row.label}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">{row.count}</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${barColor} rounded-full`}
                      style={{ width: `${Math.round((row.count / maxPriority) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {isSupportRole && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">7-Day Opened vs. Resolved</h2>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#0F6CBD] inline-block" />
                  Opened
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                  Resolved
                </span>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-7 gap-2 items-end h-36 pt-4">
              {sevenDayData.map((day) => (
                <div key={day.iso} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="flex items-end gap-1 h-24 w-full justify-center">
                    <div
                      className="w-2.5 bg-[#0F6CBD] rounded-t-xs transition-all"
                      style={{ height: `${Math.max(4, Math.round((day.opened / maxDayVal) * 88))}px` }}
                      title={`${day.iso}: ${day.opened} opened`}
                    />
                    <div
                      className="w-2.5 bg-emerald-600 rounded-t-xs transition-all"
                      style={{ height: `${Math.max(4, Math.round((day.resolved / maxDayVal) * 88))}px` }}
                      title={`${day.iso}: ${day.resolved} resolved`}
                    />
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">{day.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Priority Watchlist + Team Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`${canAssign ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-lg overflow-hidden`}>
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Priority Watchlist</h2>
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F6CBD] hover:underline whitespace-nowrap"
            >
              All Tickets
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {priorityWatchlist.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No open tickets in your queue.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-4">ID</th>
                    <th className="py-2.5 px-4">Subject</th>
                    <th className="py-2.5 px-4">Priority</th>
                    <th className="py-2.5 px-4">Assignee</th>
                    {isSupportRole && <th className="py-2.5 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {priorityWatchlist.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectTicket(t)}
                          className="text-[#0F6CBD] hover:underline font-medium"
                        >
                          {t.ticketNumber}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => onSelectTicket(t)}
                          className="text-slate-900 font-medium truncate block w-full text-left hover:text-[#0F6CBD]"
                        >
                          {t.title}
                        </button>
                        <span className="text-[11px] text-slate-500">
                          {t.department} · {t.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            t.priority === 'Critical'
                              ? 'text-red-600'
                              : t.priority === 'High'
                                ? 'text-amber-600'
                                : 'text-slate-700'
                          }`}
                        >
                          {t.priority}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                        {t.assignedToName || 'Unassigned'}
                      </td>
                      {isSupportRole && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {canAssign ? (
                            (() => {
                              const rowAgents = getAssignableAgents(t.department);
                              return (
                                <select
                                  aria-label={`Assign ${t.ticketNumber}`}
                                  value={t.assignedToId}
                                  onChange={(e) => {
                                    const found = rowAgents.find((a) => a.uid === e.target.value);
                                    if (found) onAssignTicket(t, found);
                                  }}
                                  className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-[#0F6CBD]"
                                >
                                  {(user.role !== 'Support Admin' || !t.assignedToId) && (
                                    <option value="" disabled={user.role === 'Support Admin'}>
                                      Unassigned
                                    </option>
                                  )}
                                  {t.assignedToId &&
                                    !rowAgents.some((a) => a.uid === t.assignedToId) && (
                                      <option value={t.assignedToId} disabled>
                                        {t.assignedToName || 'Current Assignee'}
                                      </option>
                                    )}
                                  {rowAgents.map((a) => (
                                    <option key={a.uid} value={a.uid}>
                                      {a.displayName}
                                    </option>
                                  ))}
                                </select>
                              );
                            })()
                          ) : (
                            t.assignedToId !== user.uid &&
                            t.department === user.department && (
                              <button
                                type="button"
                                onClick={() => onPickUpTicket(t)}
                                className="px-2.5 py-1 text-[11px] font-medium text-[#0F6CBD] border border-slate-300 rounded hover:bg-slate-100"
                              >
                                Pick Up
                              </button>
                            )
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {canAssign && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Team Workload</h2>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                {teamWorkload.length} Active
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-4">Specialist</th>
                    <th className="py-2.5 px-3 text-right">Open</th>
                    <th className="py-2.5 px-3 text-right">Crit/High</th>
                    <th className="py-2.5 px-4 text-right">Resolved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {teamWorkload.map(({ agent, openCount, criticalCount, resolvedCount }) => (
                    <tr key={agent.uid} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900">{agent.displayName}</p>
                        <p className="text-[11px] text-slate-500">{agent.role}</p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                        {openCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-600">
                        {criticalCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-600">
                        {resolvedCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Row: Categories + Top Guides + Recent Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">Categories</h2>
          <div className="mt-3 divide-y divide-slate-200">
            {categoryBreakdown.map((cat) => (
              <div key={cat.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{cat.name}</p>
                  <p className="text-[11px] text-slate-500">{cat.department}</p>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <span className="text-slate-900 font-medium">{cat.open} open</span>
                  <span className="text-slate-400"> · {cat.total} total</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Top Guides</h2>
            <button
              type="button"
              onClick={() => onNavigate('kb')}
              className="text-xs font-medium text-[#0F6CBD] hover:underline"
            >
              Browse KB
            </button>
          </div>
          <div className="mt-3 divide-y divide-slate-200">
            {topGuides.map((guide) => (
              <button
                key={guide.id}
                type="button"
                onClick={() => onOpenArticle(guide)}
                className="w-full py-2.5 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 truncate">{guide.title}</p>
                  <p className="text-[11px] text-slate-500">
                    {guide.department} · {guide.category}
                  </p>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-600 shrink-0">
                  {guide.helpfulCount} helpful
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-medium text-[#0F6CBD] hover:underline"
            >
              View All
            </button>
          </div>
          <div className="mt-3 divide-y divide-slate-200">
            {recentAlerts.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">No workflow alerts yet.</p>
            ) : (
              recentAlerts.map((n) =>
                n.ticketId ? (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onOpenNotification(n)}
                    className="w-full py-2.5 text-left hover:bg-slate-50 transition-colors"
                  >
                    <p className={`text-xs ${n.isRead ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                      {n.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{n.message}</p>
                  </button>
                ) : (
                  <div key={n.id} className="py-2.5">
                    <p className={`text-xs ${n.isRead ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                      {n.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{n.message}</p>
                  </div>
                )
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
