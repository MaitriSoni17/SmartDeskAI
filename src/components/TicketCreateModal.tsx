import React, { useEffect, useState } from 'react';
import { BookOpen, Sparkles, X } from 'lucide-react';
import type {
  AgentDirectoryEntry,
  AICategorySuggestion,
  KBArticle,
  SupportCategory,
  SupportDepartment,
  TicketPriority,
  UserProfile,
} from '../models/types';
import { smartDeskService } from '../services/FirestoreSmartDeskService';
import { PendingFilePicker } from './AttachmentUploader';

export interface TicketDraftPrefill {
  title?: string;
  description?: string;
  category?: string;
  department?: SupportDepartment;
  priority?: TicketPriority;
}

interface TicketCreateModalProps {
  isOpen: boolean;
  prefill?: TicketDraftPrefill | null;
  user: UserProfile;
  categories: SupportCategory[];
  directory: AgentDirectoryEntry[];
  kbArticles: KBArticle[];
  onClose: () => void;
  onCreated: () => void;
  onOpenArticle: (article: KBArticle) => void;
}

export const TicketCreateModal: React.FC<TicketCreateModalProps> = ({
  isOpen,
  prefill,
  user,
  categories,
  directory,
  kbArticles,
  onClose,
  onCreated,
  onOpenArticle,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState<SupportDepartment>('IT');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('Medium');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<AICategorySuggestion | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(prefill?.title ?? '');
    setDescription(prefill?.description ?? '');
    const nextDept = prefill?.department ?? 'IT';
    setDepartment(nextDept);
    const matchingCats = categories.filter((c) => c.department === nextDept && c.isActive);
    setCategory(prefill?.category || matchingCats[0]?.name || categories[0]?.name || 'General');
    setPriority(prefill?.priority ?? 'Medium');
    setFiles([]);
    setSuggestion(null);
    setErrorMsg(null);
  }, [isOpen, prefill, categories]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const deptCategories = categories.filter((c) => c.department === department && c.isActive);

  const handleDepartmentChange = (nextDept: SupportDepartment) => {
    setDepartment(nextDept);
    const firstMatch = categories.find((c) => c.department === nextDept && c.isActive);
    if (firstMatch) setCategory(firstMatch.name);
  };

  const handleSuggestAI = async () => {
    if (!title.trim() && !description.trim()) {
      setErrorMsg('Enter a brief title or description first so AI can classify and check the KB.');
      return;
    }
    setErrorMsg(null);
    setSuggesting(true);
    try {
      const res = await smartDeskService.suggestTicketCategory(title, description, kbArticles, categories);
      setSuggestion(res);
      setDepartment(res.suggestedDepartment);
      const validCat = categories.find((c) => c.name === res.suggestedCategory);
      if (validCat) setCategory(validCat.name);
      setPriority(res.suggestedPriority);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch AI category suggestion.');
    } finally {
      setSuggesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await smartDeskService.createTicket(
        {
          title,
          description,
          category: category || deptCategories[0]?.name || 'General',
          department,
          priority,
          files,
        },
        user,
        categories,
        directory
      );
      onCreated();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New Support Ticket"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Submit Support Ticket</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Routes automatically to the Support Admin or Support Team Member for the selected department.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <div>
            <label htmlFor="tkt-title" className="block text-xs font-medium text-slate-700 mb-1">
              Subject
            </label>
            <input
              id="tkt-title"
              type="text"
              required
              maxLength={240}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Concise summary of the issue"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="tkt-desc" className="block text-xs font-medium text-slate-700">
                Description
              </label>
              <button
                type="button"
                onClick={handleSuggestAI}
                disabled={suggesting}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F6CBD] hover:underline disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {suggesting ? 'Checking KB & Categories...' : 'Suggest Category & Check KB'}
              </button>
            </div>
            <textarea
              id="tkt-desc"
              required
              rows={4}
              maxLength={10000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include error messages, affected system, or steps already tried..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
            />
          </div>

          {suggestion && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900">
                  Suggested: {suggestion.suggestedDepartment} · {suggestion.suggestedCategory} · {suggestion.suggestedPriority}
                </span>
              </div>
              <p className="text-xs text-slate-600">{suggestion.reasoning}</p>

              {suggestion.deflectionArticles.length > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-700">
                    Relevant Knowledge Base Guides (might solve immediately):
                  </p>
                  {suggestion.deflectionArticles.map((def) => {
                    const matched = kbArticles.find((a) => a.id === def.id);
                    return (
                      <div key={def.id} className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-medium text-slate-900">{def.title}</span>
                          <span className="text-slate-500"> — {def.relevanceNote}</span>
                        </div>
                        {matched && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenArticle(matched);
                            }}
                            className="inline-flex items-center gap-1 text-[#0F6CBD] font-medium hover:underline shrink-0"
                          >
                            <BookOpen className="w-3 h-3" />
                            Read
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tkt-dept" className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <select
                id="tkt-dept"
                value={department}
                onChange={(e) => handleDepartmentChange(e.target.value as SupportDepartment)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
              >
                <option value="IT">IT</option>
                <option value="HR">HR</option>
                <option value="Administration">Administration</option>
              </select>
            </div>

            <div>
              <label htmlFor="tkt-cat" className="block text-xs font-medium text-slate-700 mb-1">
                Category
              </label>
              <select
                id="tkt-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
              >
                {deptCategories.length > 0 ? (
                  deptCategories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))
                ) : (
                  <option value="General">General</option>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="tkt-priority" className="block text-xs font-medium text-slate-700 mb-1">
                Priority
              </label>
              <select
                id="tkt-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>

          <PendingFilePicker files={files} onChange={setFiles} />

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md transition-colors disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
