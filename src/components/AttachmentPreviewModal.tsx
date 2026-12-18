import React, { useEffect } from 'react';
import { Download, FileText, X } from 'lucide-react';

export interface PreviewAsset {
  blobUrl: string;
  fileName: string;
  mimeType: string;
}

interface AttachmentPreviewModalProps {
  asset: PreviewAsset | null;
  onClose: () => void;
}

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({ asset, onClose }) => {
  useEffect(() => {
    if (!asset) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [asset, onClose]);

  if (!asset) return null;

  const isPdf = asset.mimeType === 'application/pdf';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${asset.fileName}`}
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-[#0F6CBD] shrink-0" />
            <span className="text-sm font-semibold text-slate-900 truncate">{asset.fileName}</span>
            <span className="text-xs text-slate-500 font-mono shrink-0">· {asset.mimeType}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={asset.blobUrl}
              download={asset.fileName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 p-4 overflow-auto flex items-center justify-center min-h-[360px]">
          {isPdf ? (
            <iframe
              src={asset.blobUrl}
              title={asset.fileName}
              className="w-full h-[72vh] bg-white border border-slate-200 rounded"
            />
          ) : (
            <img
              src={asset.blobUrl}
              alt={asset.fileName}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[72vh] object-contain rounded border border-slate-200 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
};
