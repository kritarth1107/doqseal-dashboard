"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  Plus,
  Maximize2,
  Minimize2,
  Expand,
  AlertCircle,
} from "lucide-react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

type PdfJsModule = typeof import("pdfjs-dist");

type PdfPageViewerProps = {
  fileUrl: string;
  onDocumentLoaded?: (numPages: number) => void;
  initialPage?: number;
  onPageChange?: (page: number) => void;
  className?: string;
};

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;
const FIT_WIDTH_ZOOM = "fit";
const PAGE_TURN_THRESHOLD = 80;
const PAGE_TURN_COOLDOWN = 280;

type ZoomLevel = number | typeof FIT_WIDTH_ZOOM;

let pdfjsModule: PdfJsModule | null = null;

async function loadPdfjs(): Promise<PdfJsModule> {
  if (pdfjsModule) return pdfjsModule;
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  pdfjsModule = pdfjs;
  return pdfjs;
}

export function PdfPageViewer({
  fileUrl,
  onDocumentLoaded,
  initialPage = 1,
  onPageChange,
  className = "",
}: PdfPageViewerProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [numPages, setNumPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<ZoomLevel>(FIT_WIDTH_ZOOM);
  const [renderingPage, setRenderingPage] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOverlayFullscreen, setIsOverlayFullscreen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<PDFPageProxy | null>(null);
  const renderTaskRef = useRef<ReturnType<PDFPageProxy["render"]> | null>(null);
  const activeUrlRef = useRef<string>("");
  const dragStartRef = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });
  const wheelDeltaRef = useRef(0);
  const lastPageTurnRef = useRef(0);

  useEffect(() => {
    if (!fileUrl) return;

    let cancelled = false;
    activeUrlRef.current = fileUrl;
    setLoading(true);
    setError(null);
    setPdfDoc(null);
    setNumPages(0);

    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        if (cancelled || activeUrlRef.current !== fileUrl) return;

        const pdf = await pdfjs.getDocument({
          url: fileUrl,
          withCredentials: true,
        }).promise;

        if (cancelled || activeUrlRef.current !== fileUrl) return;

        setPdfDoc(pdf);
        setNumPages(pdf.numPages);
        onDocumentLoaded?.(pdf.numPages);

        const targetPage = Math.min(Math.max(1, initialPage), pdf.numPages);
        setCurrentPage(targetPage);
      } catch (err) {
        if (!cancelled && activeUrlRef.current === fileUrl) {
          const message =
            err instanceof Error ? err.message : "Failed to load PDF";
          setError(message);
        }
      } finally {
        if (!cancelled && activeUrlRef.current === fileUrl) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fileUrl, initialPage, onDocumentLoaded]);

  const calculateEffectiveZoom = useCallback((): number => {
    if (typeof zoom === "number") return zoom;
    const container = containerRef.current;
    if (!container || !pageRef.current) return 1;
    const viewport = pageRef.current.getViewport({ scale: 1 });
    const containerWidth = container.clientWidth - 32;
    return Math.min(containerWidth / viewport.width, MAX_ZOOM);
  }, [zoom]);

  const renderPage = useCallback(async () => {
    if (!pdfDoc || !canvasRef.current) return;

    setRenderingPage(true);

    try {
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }

      const page = await pdfDoc.getPage(currentPage);
      pageRef.current = page;

      const effectiveZoom = calculateEffectiveZoom();
      const dpr = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: effectiveZoom * dpr });
      const displayViewport = page.getViewport({ scale: effectiveZoom });

      const canvas = canvasRef.current;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${displayViewport.width}px`;
      canvas.style.height = `${displayViewport.height}px`;

      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const renderTask = page.render({ canvasContext: ctx, viewport, canvas });
      renderTaskRef.current = renderTask;

      await renderTask.promise;
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.includes("Rendering cancelled")
      ) {
        return;
      }
      console.error("PDF render error:", err);
    } finally {
      setRenderingPage(false);
    }
  }, [pdfDoc, currentPage, calculateEffectiveZoom]);

  useEffect(() => {
    if (pdfDoc && numPages > 0) {
      void renderPage();
    }
  }, [pdfDoc, currentPage, zoom, numPages, renderPage]);

  useEffect(() => {
    if (zoom !== FIT_WIDTH_ZOOM) return;
    const container = containerRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver(() => {
      void renderPage();
    });
    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, [zoom, renderPage]);

  const goToPage = useCallback(
    (page: number) => {
      const target = Math.min(Math.max(1, page), numPages);
      setCurrentPage(target);
      onPageChange?.(target);
    },
    [numPages, onPageChange]
  );

  const prevPage = useCallback(() => goToPage(currentPage - 1), [currentPage, goToPage]);
  const nextPage = useCallback(() => goToPage(currentPage + 1), [currentPage, goToPage]);

  const zoomIn = useCallback(() => {
    setZoom((prev) => {
      const current = typeof prev === "number" ? prev : calculateEffectiveZoom();
      return Math.min(current + ZOOM_STEP, MAX_ZOOM);
    });
  }, [calculateEffectiveZoom]);

  const zoomOut = useCallback(() => {
    setZoom((prev) => {
      const current = typeof prev === "number" ? prev : calculateEffectiveZoom();
      return Math.max(current - ZOOM_STEP, MIN_ZOOM);
    });
  }, [calculateEffectiveZoom]);

  const resetZoom = useCallback(() => setZoom(FIT_WIDTH_ZOOM), []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const nativeFullscreen = Boolean(
        document.fullscreenElement ||
          (document as Document & { webkitFullscreenElement?: Element })
            .webkitFullscreenElement
      );
      setIsFullscreen(nativeFullscreen);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "p") {
        e.preventDefault();
        e.stopPropagation();
      }
      if (e.key === "Escape" && isOverlayFullscreen) {
        setIsOverlayFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isOverlayFullscreen]);

  const enterFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (container.requestFullscreen) {
        await container.requestFullscreen();
      } else if ("webkitRequestFullscreen" in container) {
        await (
          container as HTMLDivElement & {
            webkitRequestFullscreen: () => Promise<void>;
          }
        ).webkitRequestFullscreen();
      } else {
        setIsOverlayFullscreen(true);
      }
    } catch {
      setIsOverlayFullscreen(true);
    }
  }, []);

  const exitFullscreen = useCallback(async () => {
    if (isOverlayFullscreen) {
      setIsOverlayFullscreen(false);
      return;
    }
    try {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if ("webkitExitFullscreen" in document) {
        await (
          document as Document & { webkitExitFullscreen: () => Promise<void> }
        ).webkitExitFullscreen();
      }
    } catch {
      setIsOverlayFullscreen(false);
    }
  }, [isOverlayFullscreen]);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen || isOverlayFullscreen) {
      void exitFullscreen();
    } else {
      void enterFullscreen();
    }
  }, [isFullscreen, isOverlayFullscreen, enterFullscreen, exitFullscreen]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || numPages < 1) return;

    const onWheel = (e: WheelEvent) => {
      const now = Date.now();
      if (now - lastPageTurnRef.current < PAGE_TURN_COOLDOWN) {
        e.preventDefault();
        return;
      }

      const hasVerticalOverflow = viewport.scrollHeight > viewport.clientHeight + 1;
      const atTop = viewport.scrollTop <= 1;
      const atBottom =
        viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1;

      if (hasVerticalOverflow && !((e.deltaY > 0 && atBottom) || (e.deltaY < 0 && atTop))) {
        return;
      }

      e.preventDefault();
      wheelDeltaRef.current += e.deltaY;

      if (wheelDeltaRef.current > PAGE_TURN_THRESHOLD && currentPage < numPages) {
        goToPage(currentPage + 1);
        wheelDeltaRef.current = 0;
        lastPageTurnRef.current = now;
      } else if (wheelDeltaRef.current < -PAGE_TURN_THRESHOLD && currentPage > 1) {
        goToPage(currentPage - 1);
        wheelDeltaRef.current = 0;
        lastPageTurnRef.current = now;
      }
    };

    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [currentPage, numPages, goToPage]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const hasOverflow =
      viewport.scrollWidth > viewport.clientWidth + 1 ||
      viewport.scrollHeight > viewport.clientHeight + 1;
    if (!hasOverflow) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    viewport.scrollLeft = dragStartRef.current.scrollLeft - dx;
    viewport.scrollTop = dragStartRef.current.scrollTop - dy;
  };

  const stopDragging = () => setIsDragging(false);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
  }, []);

  const displayZoom =
    typeof zoom === "number"
      ? `${Math.round(zoom * 100)}%`
      : "Fit";

  const maxVisiblePages = 7;
  const pageButtons = (() => {
    if (numPages <= maxVisiblePages) {
      return Array.from({ length: numPages }, (_, i) => i + 1);
    }
    const half = Math.floor(maxVisiblePages / 2);
    let start = currentPage - half;
    let end = currentPage + half;

    if (start < 1) {
      start = 1;
      end = maxVisiblePages;
    } else if (end > numPages) {
      end = numPages;
      start = numPages - maxVisiblePages + 1;
    }

    const buttons: (number | "ellipsis-start" | "ellipsis-end")[] = [];
    if (start > 1) {
      buttons.push(1);
      if (start > 2) buttons.push("ellipsis-start");
    }
    for (let i = start; i <= end; i++) {
      if (!buttons.includes(i)) buttons.push(i);
    }
    if (end < numPages) {
      if (end < numPages - 1) buttons.push("ellipsis-end");
      if (!buttons.includes(numPages)) buttons.push(numPages);
    }
    return buttons;
  })();

  if (loading) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gray-50 dark:bg-zinc-950/40 rounded-xl ${className}`}
        style={{ minHeight: 420 }}
      >
        <Loader2 className="w-8 h-8 text-gray-400 animate-spin" />
        <p className="mt-3 text-sm text-gray-500 dark:text-zinc-400">
          Loading document…
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-red-50 dark:bg-red-950/20 rounded-xl ${className}`}
        style={{ minHeight: 420 }}
      >
        <AlertCircle className="w-8 h-8 text-red-500" />
        <p className="mt-3 text-sm text-red-600 dark:text-red-400 text-center px-4">
          {error}
        </p>
      </div>
    );
  }

  const inFullscreenMode = isFullscreen || isOverlayFullscreen;

  return (
    <div
      ref={containerRef}
      className={`pdf-page-viewer flex flex-col bg-gray-50 dark:bg-zinc-950/40 overflow-hidden ${
        isOverlayFullscreen
          ? "fixed inset-0 z-50 h-screen w-screen rounded-none"
          : `rounded-xl ${className}`
      }`}
    >
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={prevPage}
            disabled={currentPage <= 1}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Previous page"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={nextPage}
            disabled={currentPage >= numPages}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Next page"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <span className="ml-2 text-xs text-gray-500 dark:text-zinc-400 tabular-nums">
            Page {currentPage} of {numPages}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={zoomOut}
            disabled={
              typeof zoom === "number" && zoom <= MIN_ZOOM
            }
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Zoom out"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            className="inline-flex items-center justify-center min-w-[52px] h-7 px-2 rounded-md text-xs font-medium text-gray-700 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-zinc-800"
            title="Fit to width"
          >
            {zoom === FIT_WIDTH_ZOOM ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              displayZoom
            )}
          </button>
          <button
            type="button"
            onClick={zoomIn}
            disabled={typeof zoom === "number" && zoom >= MAX_ZOOM}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Zoom in"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800"
            aria-label={inFullscreenMode ? "Exit fullscreen" : "Fullscreen"}
            title={inFullscreenMode ? "Exit fullscreen" : "Fullscreen"}
          >
            {inFullscreenMode ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Expand className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={`flex-1 overflow-auto overscroll-contain p-4 flex items-start justify-center min-h-0 ${
          isDragging ? "cursor-grabbing select-none" : typeof zoom === "number" ? "cursor-grab" : ""
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDragging}
        onMouseLeave={stopDragging}
      >
        <div className="relative">
          {renderingPage && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-zinc-900/60 z-10">
              <Loader2 className="w-6 h-6 text-gray-400 animate-spin" />
            </div>
          )}
          <canvas
            ref={canvasRef}
            onContextMenu={handleContextMenu}
            className="block rounded-lg border border-gray-200 dark:border-zinc-700 bg-white shadow-sm select-none"
            style={{ imageRendering: "auto" }}
          />
        </div>
      </div>

      {numPages > 0 && (
        <div className="shrink-0 flex items-center justify-center gap-2 px-3 py-2 border-t border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
          <button
            type="button"
            onClick={prevPage}
            disabled={currentPage <= 1}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:text-zinc-300 border border-gray-200 dark:border-zinc-700 rounded-md hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Previous
          </button>
          <div className="flex items-center gap-1 overflow-x-auto">
            {pageButtons.map((item, idx) => {
              if (item === "ellipsis-start" || item === "ellipsis-end") {
                return (
                  <span
                    key={item}
                    className="px-1 text-xs text-gray-400 dark:text-zinc-500"
                  >
                    …
                  </span>
                );
              }
              return (
                <button
                  key={`page-${item}-${idx}`}
                  type="button"
                  onClick={() => goToPage(item)}
                  className={`min-w-7 h-7 px-2 rounded text-[11px] font-medium transition-colors ${
                    currentPage === item
                      ? "bg-gray-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={nextPage}
            disabled={currentPage >= numPages}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:text-zinc-300 border border-gray-200 dark:border-zinc-700 rounded-md hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
