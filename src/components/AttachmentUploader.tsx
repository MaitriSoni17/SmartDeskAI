import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, FileText, Image as ImageIcon, Paperclip, Trash2 } from 'lucide-react';
import type { AttachmentMeta } from '../models/types';
import { smartDeskService } from '../services/FirestoreSmartDeskService';
import type { PreviewAsset } from './AttachmentPreviewModal';

const ACCEPTED_TYPES = '.pdf,.png,.jpg,.jpeg,.webp,.svg,application/pdf,image/png,image/jpeg,image/webp,image/svg+xml';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface AttachmentListProps {
  attachments: AttachmentMeta[];
  onPreview: (asset: PreviewAsset) => void;
}

export const AttachmentList: React.FC<AttachmentListProps> = ({ attachments, onPreview }) => {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const imageAtts = attachments.filter((a) => a.mimeType !== 'application/pdf');
    for (const att of imageAtts) {
      if (thumbs[att.id]) continue;
      smartDeskService
        .fetchAttachmentBlobUrl(att)
        .then((res) => {
          if (active) {
            setThumbs((prev) => ({ ...prev, [att.id]: res.blobUrl }));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [attachments, thumbs]);

  if (attachments.length === 0) return null;

  const handleOpen = async (att: AttachmentMeta, downloadOnly = false) => {
    setErrorMsg(null);
    setLoadingId(att.id);
    try {
      const asset = await smartDeskService.fetchAttachmentBlobUrl(att);
      if (downloadOnly) {
        const a = document.createElement('a');
        a.href = asset.blobUrl;
        a.download = asset.fileName;
        a.click();
      } else {
        onPreview(asset);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load attachment.');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-2">
      {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {attachments.map((att) => {
          const isPdf = att.mimeType === 'application/pdf';
          const thumbUrl = thumbs[att.id];
          return (
            <div
              key={att.id}
              className="flex items-center justify-between gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-md"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isPdf ? (
                  <div className="w-10 h-10 rounded bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-red-600" />
                  </div>
                ) : thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt={att.fileName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded object-cover border border-slate-200 bg-white shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-5 h-5 text-[#0F6CBD]" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 truncate">{att.fileName}</p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {isPdf ? 'PDF' : 'Image'} · {formatBytes(att.sizeBytes)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpen(att, false)}
                  disabled={loadingId === att.id}
                  className="p-1.5 text-slate-600 hover:text-[#0F6CBD] hover:bg-white rounded transition-colors"
                  title="Preview attachment"
                  aria-label={`Preview ${att.fileName}`}
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleOpen(att, true)}
                  disabled={loadingId === att.id}
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded transition-colors"
                  title="Download attachment"
                  aria-label={`Download ${att.fileName}`}
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface PendingFilePickerProps {
  files: File[];
  onChange: (files: File[]) => void;
  label?: string;
}

export const PendingFilePicker: React.FC<PendingFilePickerProps> = ({
  files,
  onChange,
  label = 'Attach PDF or Images (PNG, JPG, WebP, SVG)',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;
    onChange([...files, ...selected].slice(0, 6));
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700">{label}</span>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <Paperclip className="w-3.5 h-3.5" />
          Add Files
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          multiple
          className="hidden"
          onChange={handleSelect}
        />
      </div>

      {files.length > 0 && (
        <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-slate-50">
          {files.map((file, idx) => (
            <li key={`${file.name}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {file.type === 'application/pdf' ? (
                  <FileText className="w-3.5 h-3.5 text-red-600 shrink-0" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-[#0F6CBD] shrink-0" />
                )}
                <span className="text-slate-800 truncate">{file.name}</span>
                <span className="text-slate-500 font-mono tabular-nums shrink-0">· {formatBytes(file.size)}</span>
              </div>
              <button
                type="button"
                onClick={() => onChange(files.filter((_, i) => i !== idx))}
                className="p-1 text-slate-400 hover:text-red-600 rounded"
                aria-label={`Remove ${file.name}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
