import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Edit3,
  ExternalLink,
  Plus,
  Search,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import type {
  KBArticle,
  PublicationStatus,
  SupportCategory,
  SupportDepartment,
  UserProfile,
} from '../models/types';
import { smartDeskService } from '../services/FirestoreSmartDeskService';
import type { PreviewAsset } from './AttachmentPreviewModal';
import { AttachmentList, PendingFilePicker } from './AttachmentUploader';
import type { TicketDraftPrefill } from './TicketCreateModal';

interface KnowledgeBaseViewProps {
  user: UserProfile;
  articles: KBArticle[];
  categories: SupportCategory[];
  selectedArticleId: string | null;
  onSelectArticleId: (id: string | null) => void;
  onOpenTicketFromKB: (prefill: TicketDraftPrefill) => void;
  onPreviewAttachment: (asset: PreviewAsset) => void;
}

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const KnowledgeBaseView: React.FC<KnowledgeBaseViewProps> = ({
  user,
  articles,
  categories,
  selectedArticleId,
  onSelectArticleId,
  onOpenTicketFromKB,
  onPreviewAttachment,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'All' | SupportDepartment>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | PublicationStatus>('All');
  const [helpfulDone, setHelpfulDone] = useState<Record<string, boolean>>({});
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<KBArticle | null>(null);

  // Editor form state
  const [edTitle, setEdTitle] = useState('');
  const [edDept, setEdDept] = useState<SupportDepartment>('IT');
  const [edCategory, setEdCategory] = useState('');
  const [edContent, setEdContent] = useState('');
  const [edLinkUrl, setEdLinkUrl] = useState('');
  const [edKeywords, setEdKeywords] = useState('');
  const [edSteps, setEdSteps] = useState('');
  const [edStatus, setEdStatus] = useState<PublicationStatus>('Published');
  const [edFiles, setEdFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAdmin = user.role === 'Administrator';
  const isSupportAdmin = user.role === 'Support Admin';
  const isSupportMember = user.role === 'Support Team Member';
  const canAuthor = isAdmin || isSupportAdmin || isSupportMember;
  const userSupportDept: SupportDepartment =
    user.department === 'HR' || user.department === 'Administration' ? user.department : 'IT';

  const filteredArticles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return articles.filter((a) => {
      if (deptFilter !== 'All' && a.department !== deptFilter) return false;
      if (statusFilter !== 'All' && a.publicationStatus !== statusFilter) return false;
      if (q) {
        const hay = `${a.title} ${a.category} ${a.content} ${a.keywords.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [articles, search, deptFilter, statusFilter]);

  const activeArticle = useMemo(() => {
    if (selectedArticleId) {
      const found = articles.find((a) => a.id === selectedArticleId);
      if (found) return found;
    }
    return filteredArticles[0] ?? null;
  }, [articles, filteredArticles, selectedArticleId]);

  useEffect(() => {
    if (!editorOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditorOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [editorOpen]);

  const openEditor = (article: KBArticle | null) => {
    setErrorMsg(null);
    setEditingArticle(article);
    if (article) {
      setEdTitle(article.title);
      setEdDept(article.department);
      setEdCategory(article.category);
      setEdContent(article.content);
      setEdLinkUrl(article.linkUrl || '');
      setEdKeywords(article.keywords.join(', '));
      setEdSteps(article.procedureSteps.join('\n'));
      setEdStatus(article.publicationStatus);
    } else {
      const defaultDept: SupportDepartment = isAdmin ? 'IT' : userSupportDept;
      setEdTitle('');
      setEdDept(defaultDept);
      setEdCategory(categories.find((c) => c.department === defaultDept)?.name || 'General');
      setEdContent('');
      setEdLinkUrl('');
      setEdKeywords('');
      setEdSteps('');
      setEdStatus(isSupportMember ? 'Draft' : 'Published');
    }
    setEdFiles([]);
    setEditorOpen(true);
  };

  const canEditSelected = (article: KBArticle): boolean => {
    if (isAdmin) return true;
    if (isSupportAdmin && article.department === userSupportDept) return true;
    if (isSupportMember && article.department === userSupportDept && article.publicationStatus === 'Draft') return true;
    return false;
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const savedId = await smartDeskService.saveKBArticle(
        {
          id: editingArticle?.id,
          title: edTitle,
          category: edCategory,
          department: isAdmin ? edDept : userSupportDept,
          content: edContent,
          linkUrl: edLinkUrl,
          keywords: edKeywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          procedureSteps: edSteps
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          publicationStatus: isSupportMember ? 'Draft' : edStatus,
          files: edFiles,
        },
        editingArticle,
        user
      );
      setEditorOpen(false);
      onSelectArticleId(savedId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save article.');
    } finally {
      setSaving(false);
    }
  };

  const handleHelpful = async (article: KBArticle) => {
    if (helpfulDone[article.id]) return;
    setHelpfulDone((prev) => ({ ...prev, [article.id]: true }));
    await smartDeskService.incrementKBHelpful(article).catch(() => undefined);
  };

  const handleSelectArticle = (article: KBArticle) => {
    onSelectArticleId(article.id);
    if (article.publicationStatus === 'Published') {
      smartDeskService.incrementKBView(article).catch(() => undefined);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Knowledge Base</h1>
          <p className="text-xs text-slate-500 mt-1">
            <span>{filteredArticles.length} guides</span>
            <span aria-hidden="true"> · </span>
            <span>Grounds SmartDesk AI responses</span>
          </p>
        </div>

        {canAuthor && (
          <button
            type="button"
            onClick={() => openEditor(null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            {isSupportMember ? `Draft ${userSupportDept} Guide` : 'New Guide'}
          </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search articles, keywords, error codes..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <select
            aria-label="Filter KB by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as 'All' | SupportDepartment)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
          >
            <option value="All">All Departments</option>
            <option value="IT">IT</option>
            <option value="HR">HR</option>
            <option value="Administration">Administration</option>
          </select>

          {canAuthor && (
            <select
              aria-label="Filter KB by publication status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | PublicationStatus)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
            >
              <option value="All">All Statuses</option>
              <option value="Published">Published</option>
              <option value="Draft">Draft</option>
              <option value="Archived">Archived</option>
            </select>
          )}
        </div>
      </div>

      {/* Two-Column List + Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
          {filteredArticles.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No Knowledge Base guides match your search.
            </div>
          ) : (
            filteredArticles.map((art) => {
              const isSelected = activeArticle?.id === art.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => handleSelectArticle(art)}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      {art.department} · {art.category}
                    </span>
                    <span
                      className={`font-medium ${
                        art.publicationStatus === 'Draft'
                          ? 'text-amber-700'
                          : art.publicationStatus === 'Archived'
                            ? 'text-slate-400'
                            : 'text-emerald-700'
                      }`}
                    >
                      {art.publicationStatus}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{art.title}</p>
                  <p className="mt-1 text-xs text-slate-600 line-clamp-2">{art.content}</p>
                  <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                    <span>{art.helpfulCount} helpful</span>
                    <span aria-hidden="true">·</span>
                    <span>{art.viewCount} views</span>
                    {art.attachments.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{art.attachments.length} file(s)</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Reader Pane */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
          {!activeArticle ? (
            <div className="py-12 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-900">Select an article to read</p>
              <p className="text-xs text-slate-500">
                Choose any guide from the left directory to view steps and attachments.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{activeArticle.department}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeArticle.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-700">{activeArticle.publicationStatus}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Reviewed {activeArticle.lastReviewed}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-semibold text-slate-900 text-balance">
                    {activeArticle.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">Owner: {activeArticle.ownerName}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {canEditSelected(activeArticle) && (
                    <button
                      type="button"
                      onClick={() => openEditor(activeArticle)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        smartDeskService.deleteKBArticle(activeArticle.id);
                        onSelectArticleId(null);
                      }}
                      className="p-1.5 text-slate-500 hover:text-red-600 border border-slate-300 rounded-md"
                      aria-label="Delete article"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {activeArticle.content}
              </div>

              {isSafeExternalUrl(activeArticle.linkUrl) && (
                <div>
                  <a
                    href={activeArticle.linkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F6CBD] hover:underline"
                  >
                    Open Reference Resource
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {activeArticle.procedureSteps.length > 0 && (
                <div className="pt-2">
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide mb-3">
                    Procedure Steps
                  </h3>
                  <ol className="space-y-2.5">
                    {activeArticle.procedureSteps.map((step, i) => (
                      <li key={i} className="flex items-start gap-3 text-sm text-slate-800">
                        <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-xs font-mono tabular-nums font-semibold text-slate-700 flex items-center justify-center shrink-0">
                          {i + 1}
                        </span>
                        <span className="pt-0.5 leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {activeArticle.attachments.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-900">Reference Files</h3>
                  <AttachmentList
                    attachments={activeArticle.attachments}
                    onPreview={onPreviewAttachment}
                  />
                </div>
              )}

              {activeArticle.keywords.length > 0 && (
                <div className="pt-3 border-t border-slate-200 text-xs text-slate-500">
                  Keywords: <span className="text-slate-700">{activeArticle.keywords.join(' · ')}</span>
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleHelpful(activeArticle)}
                  disabled={Boolean(helpfulDone[activeArticle.id])}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60"
                >
                  <ThumbsUp className="w-3.5 h-3.5 text-[#0F6CBD]" />
                  <span>
                    {helpfulDone[activeArticle.id] ? 'Marked Helpful' : 'Helpful'} (
                    <span className="font-mono tabular-nums">{activeArticle.helpfulCount}</span>)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onOpenTicketFromKB({
                      title: `Help needed: ${activeArticle.title}`,
                      description: `Reviewed KB guide "${activeArticle.title}" but still need assistance.`,
                      department: activeArticle.department,
                      category: activeArticle.category,
                      priority: 'Medium',
                    })
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md transition-colors"
                >
                  Still Need Help? Open Ticket
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Article Editor Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Knowledge Base Article Editor"
          onClick={() => setEditorOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                {editingArticle ? 'Edit Knowledge Base Article' : 'Create Knowledge Base Article'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close editor"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveArticle} className="flex-1 overflow-y-auto p-6 space-y-4">
              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={edTitle}
                  onChange={(e) => setEdTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <select
                    value={edDept}
                    disabled={!isAdmin}
                    onChange={(e) => setEdDept(e.target.value as SupportDepartment)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md disabled:bg-slate-100"
                  >
                    <option value="IT">IT</option>
                    <option value="HR">HR</option>
                    <option value="Administration">Administration</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={edCategory}
                    onChange={(e) => setEdCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {(() => {
                      const deptCats = categories.filter((c) => c.department === (isAdmin ? edDept : userSupportDept));
                      return deptCats.length > 0 ? (
                        deptCats.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))
                      ) : (
                        <option value="General">General</option>
                      );
                    })()}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Publication Status
                  </label>
                  <select
                    value={isSupportMember ? 'Draft' : edStatus}
                    disabled={isSupportMember}
                    onChange={(e) => setEdStatus(e.target.value as PublicationStatus)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md disabled:bg-slate-100"
                  >
                    <option value="Draft">Draft</option>
                    {!isSupportMember && <option value="Published">Published</option>}
                    {!isSupportMember && <option value="Archived">Archived</option>}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Article Content</label>
                <textarea
                  rows={4}
                  required
                  value={edContent}
                  onChange={(e) => setEdContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Procedure Steps (one step per line)
                </label>
                <textarea
                  rows={4}
                  value={edSteps}
                  onChange={(e) => setEdSteps(e.target.value)}
                  placeholder="Step 1&#10;Step 2"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Keywords (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={edKeywords}
                    onChange={(e) => setEdKeywords(e.target.value)}
                    placeholder="vpn, mfa, certificate"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    External Reference URL (optional)
                  </label>
                  <input
                    type="url"
                    value={edLinkUrl}
                    onChange={(e) => setEdLinkUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <PendingFilePicker files={edFiles} onChange={setEdFiles} label="Attach Reference PDF or Images" />

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Article'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
