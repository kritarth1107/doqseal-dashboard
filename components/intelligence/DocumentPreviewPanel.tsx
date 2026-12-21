"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, X } from "lucide-react";
import { Shimmer } from "@/components/ui/Shimmer";
import { PdfPageViewer } from "@/components/documents/PdfPageViewer";

export type PreviewDocument = {
  id: string;
  title: string;
  href: string;
};

type LoadedDoc = {
  id: string;
  mimeType: string;
  originalFilename: string;
  displayTitle?: string | null;
  filePurgedAt?: string | null;
};

export function DocumentPreviewPanel({
  doc,
  onClose,
}: {
  doc: PreviewDocument;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<LoadedDoc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetchingId, setFetchingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    (async () => {
      setFetchingId(doc.id);
      try {
        const res = await fetch(`/api/documents/${doc.id}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not open this document");
        if (!cancelled) {
          setLoaded(data as LoadedDoc);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled && !(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Could not open this document");
          setLoaded(null);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [doc.id]);

  const isLoading = fetchingId !== loaded?.id && !error;

  const title = loaded?.displayTitle?.trim() || loaded?.originalFilename || doc.title;
  const fileUrl = `/api/documents/${doc.id}/file`;
  const mime = (loaded?.mimeType || "").toLowerCase();
  const isPdf = mime.includes("pdf");
  const isImage = mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp)$/i.test(mime);

  return (
    <aside className="hidden md:flex w-[min(560px,48vw)] shrink-0 flex-col h-full border-l border-gray-200 dark:border-white/10 bg-[#f3f4f6] dark:bg-[#0b1220]">
      <div className="shrink-0 flex items-center gap-2 border-b border-gray-200 dark:border-white/10 bg-white dark:bg-[#111827] px-3 py-2.5">
        <FileText className="h-4 w-4 shrink-0 text-[#2563eb]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-900 dark:text-slate-100">{title}</p>
          {loaded?.originalFilename && loaded.originalFilename !== title && (
            <p className="truncate text-[11px] text-gray-400">{loaded.originalFilename}</p>
          )}
        </div>
        <Link
          href={doc.href}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          Details
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          aria-label="Close document"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="document-preview-panel flex-1 min-h-0 overflow-auto p-4">
        {isLoading && (
          <div className="h-full min-h-[16rem]" aria-busy="true" aria-label="Loading document">
            <Shimmer className="h-full min-h-[16rem] w-full rounded-xl" />
          </div>
        )}
        {error && (
          <p className="text-sm text-red-600">{error}</p>
        )}
        {loaded?.filePurgedAt && (
          <p className="text-sm text-gray-500">
            The original file was removed. Extracted context is still available in chat.
          </p>
        )}
        {loaded && !loaded.filePurgedAt && isPdf && (
          <PdfPageViewer
            fileUrl={fileUrl}
            className="h-full min-h-[70vh]"
          />
        )}
        {loaded && !loaded.filePurgedAt && !isPdf && isImage && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={fileUrl}
            alt={title}
            className="mx-auto max-w-full rounded-lg border border-gray-200 bg-white shadow-sm dark:border-white/10"
          />
        )}
        {loaded && !loaded.filePurgedAt && !isPdf && !isImage && (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600 dark:border-white/10 dark:bg-[#111827] dark:text-slate-300">
            <p>This file type is not previewable.</p>
          </div>
        )}
      </div>
    </aside>
  );
}
