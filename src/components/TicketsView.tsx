import React, { useMemo, useState } from 'react';
import { Paperclip, Plus, Search } from 'lucide-react';
import type {
  SupportCategory,
  SupportDepartment,
  Ticket,
  TicketPriority,
  UserProfile,
} from '../models/types';

interface TicketsViewProps {
  user: UserProfile;
  tickets: Ticket[];
  categories: SupportCategory[];
  onOpenNewTicket: () => void;
  onSelectTicket: (ticket: Ticket) => void;
}

type QueueTab = 'All' | 'Assigned to Me' | 'Open' | 'Waiting on Employee' | 'Resolved';

export const TicketsView: React.FC<TicketsViewProps> = ({
  user,
  tickets,
  categories,
  onOpenNewTicket,
  onSelectTicket,
}) => {
  const [tab, setTab] = useState<QueueTab>('All');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TicketPriority>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [deptFilter, setDeptFilter] = useState<'All' | SupportDepartment>('All');

  const isAdmin = user.role === 'Administrator';
  const isSupportRole = user.role !== 'End Employee';

  const visibleTabs: QueueTab[] = isSupportRole
    ? ['All', 'Assigned to Me', 'Open', 'Waiting on Employee', 'Resolved']
    : ['All', 'Open', 'Waiting on Employee', 'Resolved'];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (tab === 'Assigned to Me' && t.assignedToId !== user.uid) return false;
      if (tab === 'Open' && (t.status === 'Resolved' || t.status === 'Closed' || t.status === 'Waiting on Employee')) {
        return false;
      }
      if (tab === 'Waiting on Employee' && t.status !== 'Waiting on Employee') return false;
      if (tab === 'Resolved' && t.status !== 'Resolved' && t.status !== 'Closed') return false;

      if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (isAdmin && deptFilter !== 'All' && t.department !== deptFilter) return false;

      if (q) {
        const hay = `${t.ticketNumber} ${t.title} ${t.description} ${t.requesterName} ${t.assignedToName} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, tab, priorityFilter, categoryFilter, deptFilter, search, isAdmin, user.uid]);

  const tabCounts = useMemo(
    () => ({
      All: tickets.length,
      'Assigned to Me': tickets.filter((t) => t.assignedToId === user.uid).length,
      Open: tickets.filter((t) => t.status === 'New' || t.status === 'In Progress').length,
      'Waiting on Employee': tickets.filter((t) => t.status === 'Waiting on Employee').length,
      Resolved: tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length,
    }),
    [tickets, user.uid]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Support Tickets</h1>
          <p className="text-xs text-slate-500 mt-1">
            <span>{filtered.length} shown</span>
            <span aria-hidden="true"> · </span>
            <span>{tickets.length} total accessible</span>
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewTicket}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Ticket
        </button>
      </div>

      {/* Queue Segmented Tabs + Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {visibleTabs.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {key} <span className="font-mono tabular-nums text-slate-400 ml-1">{tabCounts[key]}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, title, requester..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-52 focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
            />
          </div>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TicketPriority)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
          >
            <option value="All">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
          >
            <option value="All">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          {isAdmin && (
            <select
              aria-label="Filter by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as 'All' | SupportDepartment)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
            >
              <option value="All">All Departments</option>
              <option value="IT">IT</option>
              <option value="HR">HR</option>
              <option value="Administration">Administration</option>
            </select>
          )}
        </div>
      </div>

      {/* High-Density Ticket Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No matching tickets found</p>
            <p className="text-xs text-slate-500">
              Adjust your active filters or submit a new support request.
            </p>
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F6CBD] rounded-md hover:bg-[#0c5aa0]"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Ticket
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Ticket</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Requester</th>
                  <th className="py-2.5 px-4">Assignee</th>
                  <th className="py-2.5 px-4 text-right">Files</th>
                  <th className="py-2.5 px-4 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTicket(t)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-[#0F6CBD] whitespace-nowrap">
                      {t.ticketNumber}
                    </td>
                    <td className="py-2.5 px-4 max-w-[300px]">
                      <p className="font-medium text-slate-900 truncate">{t.title}</p>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {t.department} · {t.category}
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
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          t.status === 'Resolved' || t.status === 'Closed'
                            ? 'text-emerald-700'
                            : t.status === 'Waiting on Employee'
                              ? 'text-amber-700'
                              : 'text-slate-800'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{t.requesterName}</td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {t.assignedToName || 'Unassigned'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {t.attachments.length > 0 ? (
                        <span className="inline-flex items-center gap-1 text-slate-700">
                          <Paperclip className="w-3 h-3" />
                          {t.attachments.length}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {t.displayDate || t.created.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
