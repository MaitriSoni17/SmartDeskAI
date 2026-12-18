import React, { useEffect, useState } from 'react';
import {
  FileText,
  Lock,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AgentDirectoryEntry,
  KBArticle,
  Ticket,
  TicketComment,
  TicketHistoryEntry,
  TicketPriority,
  TicketStatus,
  UserProfile,
} from '../models/types';
import { smartDeskService } from '../services/FirestoreSmartDeskService';
import type { PreviewAsset } from './AttachmentPreviewModal';
import { AttachmentList, PendingFilePicker } from './AttachmentUploader';

interface TicketDetailDrawerProps {
  ticket: Ticket | null;
  user: UserProfile;
  directory: AgentDirectoryEntry[];
  kbArticles: KBArticle[];
  ticketHistory: TicketHistoryEntry[];
  onClose: () => void;
  onPreviewAttachment: (asset: PreviewAsset) => void;
}

export const TicketDetailDrawer: React.FC<TicketDetailDrawerProps> = ({
  ticket,
  user,
  directory,
  kbArticles,
  ticketHistory,
  onClose,
  onPreviewAttachment,
}) => {
  const [comments, setComments] = useState<TicketComment[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [activeTab, setActiveTab] = useState<'details' | 'history'>('details');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!ticket) return;
    setResolutionDraft(ticket.resolution || '');
    setPendingFiles([]);
    setReplyBody('');
    setIsInternalNote(false);
    setActiveTab('details');
    setErrorMsg(null);

    const unsub = smartDeskService.subscribeTicketComments(
      ticket,
      user,
      (list) => setComments(list),
      (err) => setErrorMsg(err.message)
    );
    return () => unsub();
  }, [ticket, user]);

  useEffect(() => {
    if (!ticket) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ticket, onClose]);

  if (!ticket) return null;

  const isAdmin = user.role === 'Administrator';
  const isSupportAdmin =
    user.role === 'Support Admin' &&
    (ticket.department === user.department || ticket.assignedToId === user.uid);
  const isAssignedMember = user.role === 'Support Team Member' && ticket.assignedToId === user.uid;
  const canTriage = isAdmin || isSupportAdmin || isAssignedMember;
  const canReassign = isAdmin || isSupportAdmin;
  const canEscalate = isAdmin || isSupportAdmin;
  const canPostInternal = isAdmin || isSupportAdmin || isAssignedMember;
  const canReopen = ticket.requesterId === user.uid && ticket.status === 'Resolved';
  const canAddAttachment = canTriage || (ticket.requesterId === user.uid && ticket.status !== 'Closed');

  const assignableAgents = directory.filter((d) => {
    if (!d.isActive || d.department !== ticket.department) return false;
    if (user.role === 'Support Admin') {
      return d.role === 'Support Team Member';
    }
    return d.role === 'Support Team Member' || d.role === 'Support Admin';
  });

  const scopedHistory = isAdmin
    ? ticketHistory.filter((h) => h.ticketId === ticket.id || h.ticketLookup === ticket.ticketNumber)
    : [];

  const handleFieldUpdate = async (
    updates: Parameters<typeof smartDeskService.updateTicket>[1],
    label: string
  ) => {
    setErrorMsg(null);
    setBusyAction(label);
    try {
      await smartDeskService.updateTicket(ticket, updates, user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyBody.trim()) return;
    setErrorMsg(null);
    setBusyAction('comment');
    try {
      await smartDeskService.addTicketComment(ticket, replyBody, canPostInternal && isInternalNote, user);
      setReplyBody('');
      setIsInternalNote(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadAttachments = async () => {
    if (pendingFiles.length === 0) return;
    await handleFieldUpdate({ files: pendingFiles }, 'upload');
    setPendingFiles([]);
  };

  const handleGenerateAISummary = async () => {
    setErrorMsg(null);
    setBusyAction('summary');
    try {
      const summary = await smartDeskService.summarizeTicket(ticket, comments);
      await smartDeskService.updateTicket(ticket, { aiSummary: summary }, user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to summarize ticket.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDraftAIReply = async () => {
    setErrorMsg(null);
    setBusyAction('draft');
    try {
      const draft = await smartDeskService.draftAgentReply(ticket, comments, kbArticles);
      setReplyBody(draft.draftReply);
      setIsInternalNote(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to draft AI reply.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Ticket ${ticket.ticketNumber}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono tabular-nums font-semibold text-[#0F6CBD]">
                {ticket.ticketNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>{ticket.department}</span>
              <span aria-hidden="true">·</span>
              <span>{ticket.category}</span>
              <span aria-hidden="true">·</span>
              <span className={ticket.priority === 'Critical' ? 'text-red-600 font-semibold' : ''}>
                {ticket.priority}
              </span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 leading-snug">{ticket.title}</h2>
            <p className="mt-1 text-xs text-slate-500">
              Requested by <span className="font-medium text-slate-700">{ticket.requesterName}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">{ticket.created.slice(0, 10)}</span>
              {ticket.closedOn && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">Closed {ticket.closedOn.slice(0, 10)}</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket drawer"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Admin-Only Tabs */}
        {isAdmin && (
          <div className="px-6 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === 'details'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ticket Details
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === 'history'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ticket History ({scopedHistory.length})
            </button>
          </div>
        )}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {activeTab === 'history' && isAdmin ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Audit Trail (Administrator Only)</h3>
              {scopedHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No recorded history events for this ticket.</p>
              ) : (
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                        <th className="py-2 px-3">Action</th>
                        <th className="py-2 px-3">Change</th>
                        <th className="py-2 px-3">By</th>
                        <th className="py-2 px-3 text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {scopedHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="py-2 px-3 font-medium text-slate-900">{h.action}</td>
                          <td className="py-2 px-3 text-slate-600">
                            <span>{h.oldValue}</span>
                            <span className="mx-1 text-slate-400">→</span>
                            <span className="text-slate-900">{h.newValue}</span>
                          </td>
                          <td className="py-2 px-3 text-slate-700">{h.changedBy}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                            {h.changedOn.slice(0, 10)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Description */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                  Issue Description
                </h3>
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200 rounded-md p-4">
                  {ticket.description}
                </p>
              </div>

              {/* Triage & Assignment Controls */}
              <div className="border border-slate-200 rounded-md p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">Status &amp; Routing</h3>
                  {canReopen && (
                    <button
                      type="button"
                      onClick={() => smartDeskService.reopenTicket(ticket, user)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F6CBD] border border-[#0F6CBD] rounded-md hover:bg-slate-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reopen Ticket
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Status</label>
                    {canTriage ? (
                      <select
                        value={ticket.status}
                        disabled={busyAction === 'status'}
                        onChange={(e) =>
                          handleFieldUpdate({ status: e.target.value as TicketStatus }, 'status')
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                      >
                        <option value="New">New</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Waiting on Employee">Waiting on Employee</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Closed">Closed</option>
                      </select>
                    ) : (
                      <p className="text-xs font-medium text-slate-900 py-1.5">{ticket.status}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Priority</label>
                    {canTriage ? (
                      <select
                        value={ticket.priority}
                        disabled={busyAction === 'priority'}
                        onChange={(e) =>
                          handleFieldUpdate({ priority: e.target.value as TicketPriority }, 'priority')
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        {(canEscalate || ticket.priority === 'Critical') && (
                          <option value="Critical">Critical</option>
                        )}
                      </select>
                    ) : (
                      <p className="text-xs font-medium text-slate-900 py-1.5">{ticket.priority}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Assigned To</label>
                    {canReassign ? (
                      <select
                        value={ticket.assignedToId}
                        disabled={busyAction === 'assign'}
                        onChange={(e) => {
                          const found = assignableAgents.find((a) => a.uid === e.target.value);
                          if (user.role === 'Support Admin' && !found) return;
                          handleFieldUpdate(
                            {
                              assignedToId: found?.uid ?? '',
                              assignedToName: found?.displayName ?? 'Unassigned',
                            },
                            'assign'
                          );
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                      >
                        {(user.role !== 'Support Admin' || !ticket.assignedToId) && (
                          <option value="" disabled={user.role === 'Support Admin'}>
                            Unassigned
                          </option>
                        )}
                        {ticket.assignedToId &&
                          !assignableAgents.some((a) => a.uid === ticket.assignedToId) && (
                            <option value={ticket.assignedToId} disabled>
                              {ticket.assignedToName || 'Current Assignee'}
                            </option>
                          )}
                        {assignableAgents.map((a) => (
                          <option key={a.uid} value={a.uid}>
                            {a.displayName} ({a.role})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-xs font-medium text-slate-900 py-1.5">
                        {ticket.assignedToName || 'Unassigned'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Resolution */}
                {(canTriage || ticket.resolution) && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <label className="block text-[11px] font-medium text-slate-500">
                      Resolution Notes
                    </label>
                    {canTriage ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <textarea
                          rows={2}
                          value={resolutionDraft}
                          onChange={(e) => setResolutionDraft(e.target.value)}
                          placeholder="Document the verified fix or root cause..."
                          className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                        />
                        <button
                          type="button"
                          disabled={busyAction === 'resolution'}
                          onClick={() =>
                            handleFieldUpdate({ resolution: resolutionDraft }, 'resolution')
                          }
                          className="px-3 py-2 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md self-end whitespace-nowrap disabled:opacity-60"
                        >
                          {busyAction === 'resolution' ? 'Saving...' : 'Save Resolution'}
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-800 bg-slate-50 p-2.5 rounded border border-slate-200">
                        {ticket.resolution}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* AI Ticket Summary */}
              {(canTriage || ticket.aiSummary) && (
                <div className="border border-slate-200 rounded-md p-4 space-y-3 bg-slate-50/70">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#0F6CBD]" />
                      <h3 className="text-xs font-semibold text-slate-900">AI Ticket Summary</h3>
                    </div>
                    {canTriage && (
                      <button
                        type="button"
                        onClick={handleGenerateAISummary}
                        disabled={busyAction === 'summary'}
                        className="px-3 py-1.5 text-xs font-medium text-[#0F6CBD] bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60"
                      >
                        {busyAction === 'summary'
                          ? 'Summarizing...'
                          : ticket.aiSummary
                            ? 'Refresh Summary'
                            : 'Summarize Ticket'}
                      </button>
                    )}
                  </div>
                  {ticket.aiSummary ? (
                    <div className="space-y-2 text-xs text-slate-700">
                      <p className="text-slate-900">{ticket.aiSummary.summary}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200">
                        <div>
                          <span className="font-semibold text-slate-900 block">Key Issue</span>
                          <span>{ticket.aiSummary.keyIssue}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 block">Actions Taken</span>
                          <span>{ticket.aiSummary.actionsTaken}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 block">Next Step</span>
                          <span>{ticket.aiSummary.nextStep}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Generate a structured summary of the issue description and comment thread.
                    </p>
                  )}
                </div>
              )}

              {/* Attachments */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-slate-500" />
                  <h3 className="text-xs font-semibold text-slate-900">
                    Attachments ({ticket.attachments.length})
                  </h3>
                </div>
                <AttachmentList attachments={ticket.attachments} onPreview={onPreviewAttachment} />
                {canAddAttachment && (
                  <div className="p-3 border border-slate-200 rounded-md space-y-2">
                    <PendingFilePicker
                      files={pendingFiles}
                      onChange={setPendingFiles}
                      label="Add PDF or Image Attachment"
                    />
                    {pendingFiles.length > 0 && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleUploadAttachments}
                          disabled={busyAction === 'upload'}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F6CBD] rounded-md hover:bg-[#0c5aa0] disabled:opacity-60"
                        >
                          {busyAction === 'upload' ? 'Uploading...' : 'Upload Files'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Comments & Internal Notes */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-slate-500" />
                    <h3 className="text-xs font-semibold text-slate-900">
                      Conversation ({comments.length})
                    </h3>
                  </div>
                  {canTriage && (
                    <button
                      type="button"
                      onClick={handleDraftAIReply}
                      disabled={busyAction === 'draft'}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F6CBD] hover:underline disabled:opacity-60"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {busyAction === 'draft' ? 'Drafting...' : 'AI KB Draft Reply'}
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {comments.length === 0 ? (
                    <p className="text-xs text-slate-500">No replies posted yet.</p>
                  ) : (
                    comments.map((c) => (
                      <div
                        key={c.id}
                        className={`p-3 rounded-md border text-xs ${
                          c.isInternalNote
                            ? 'bg-amber-50/70 border-amber-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mb-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900">{c.authorName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{c.authorRole}</span>
                            {c.isInternalNote && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                  <Lock className="w-3 h-3" />
                                  Internal Support Note
                                </span>
                              </>
                            )}
                          </div>
                          <span className="font-mono tabular-nums">{c.createdAt.slice(0, 16).replace('T', ' ')}</span>
                        </div>
                        <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{c.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendComment} className="space-y-2 pt-2">
                  <textarea
                    rows={3}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={
                      canPostInternal && isInternalNote
                        ? 'Write an internal note visible only to Support & Admin specialists...'
                        : 'Write a public reply to the ticket thread...'
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                  />
                  <div className="flex items-center justify-between gap-3">
                    {canPostInternal ? (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isInternalNote}
                          onChange={(e) => setIsInternalNote(e.target.checked)}
                          className="rounded border-slate-300 text-[#0F6CBD] focus:ring-[#0F6CBD]"
                        />
                        <span>Internal Support Note (hidden from employee)</span>
                      </label>
                    ) : (
                      <span className="text-[11px] text-slate-500">Public reply visible to assigned support agent</span>
                    )}

                    <button
                      type="submit"
                      disabled={busyAction === 'comment' || !replyBody.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md transition-colors disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {busyAction === 'comment' ? 'Posting...' : 'Post Reply'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Workflow Log */}
              <div className="pt-2 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                  Workflow Activity
                </h3>
                <ul className="space-y-1 text-xs text-slate-600">
                  {ticket.workflowLog.map((entry, idx) => (
                    <li key={idx} className="font-mono text-[11px]">
                      · {entry}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
