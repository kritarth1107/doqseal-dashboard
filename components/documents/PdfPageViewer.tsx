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

type ZoomLevel = number | typeof FIT_WIDTH_ZOOM;

let pdfjsModule: PdfJsModule | null = null;

async function loadPdfjs(): Promise<PdfJsModule> {
  if (pdfjsModule) return pdfjsModule;
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  pdfjsModule = pdfjs;
  return pdfjs;
}

function clampPage(page: number, numPages: number) {
  if (numPages < 1) return 1;
  return Math.min(Math.max(1, page), numPages);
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
  const [containerWidth, setContainerWidth] = useState(0);

  const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const baseWidthRef = useRef(612);
  const dragStartRef = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });
  const activeUrlRef = useRef("");
  const initialPageRef = useRef(initialPage);
  const onDocumentLoadedRef = useRef(onDocumentLoaded);
  const onPageChangeRef = useRef(onPageChange);
  const currentPageRef = useRef(currentPage);
  const scrollLockRef = useRef<number | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);
  const didInitialScrollRef = useRef(false);

  initialPageRef.current = initialPage;
  onDocumentLoadedRef.current = onDocumentLoaded;
  onPageChangeRef.current = onPageChange;
  currentPageRef.current = currentPage;

  useEffect(() => {
    if (!fileUrl) return;

    let cancelled = false;
    activeUrlRef.current = fileUrl;
    didInitialScrollRef.current = false;
    scrollLockRef.current = null;
    setLoading(true);
    setError(null);
    setPdfDoc(null);
    setNumPages(0);
    setZoom(FIT_WIDTH_ZOOM);

    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        if (cancelled || activeUrlRef.current !== fileUrl) return;

        const pdf = await pdfjs.getDocument({
          url: fileUrl,
          withCredentials: true,
        }).promise;

        if (cancelled || activeUrlRef.current !== fileUrl) return;

        const first = await pdf.getPage(1);
        baseWidthRef.current = first.getViewport({ scale: 1 }).width || 612;

        const targetPage = clampPage(initialPageRef.current, pdf.numPages);
        setPdfDoc(pdf);
        setNumPages(pdf.numPages);
        setCurrentPage(targetPage);
        onDocumentLoadedRef.current?.(pdf.numPages);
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
  }, [fileUrl]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => setContainerWidth(container.clientWidth);
    measure();

    if (typeof ResizeObserver === "undefined") return;
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, [pdfDoc, isFullscreen, isOverlayFullscreen]);

  const fitScale = useCallback(() => {
    const width = (containerWidth || containerRef.current?.clientWidth || 0) - 32;
    if (width < 40 || baseWidthRef.current <= 0) return 1;
    return Math.min(Math.max(width / baseWidthRef.current, MIN_ZOOM), MAX_ZOOM);
  }, [containerWidth]);

  const effectiveScale = zoom === FIT_WIDTH_ZOOM ? fitScale() : zoom;

  useEffect(() => {
    if (!pdfDoc || numPages < 1) return;

    let cancelled = false;
    const tasks: Array<{ cancel: () => void }> = [];

    const renderAll = async () => {
      setRenderingPage(true);
      const scale = effectiveScale;
      const dpr = window.devicePixelRatio || 1;
      let widest = baseWidthRef.current;

      try {
        for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
          if (cancelled) return;
          const page: PDFPageProxy = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const natural = page.getViewport({ scale: 1 });
          widest = Math.max(widest, natural.width);

          const canvas = canvasRefs.current.get(pageNumber);
          if (!canvas) continue;

          const viewport = page.getViewport({ scale: scale * dpr });
          const display = page.getViewport({ scale });
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = `${display.width}px`;
          canvas.style.height = `${display.height}px`;

          let ctx: CanvasRenderingContext2D | null = null;
          try {
            ctx = canvas.getContext("2d", { alpha: false });
          } catch {
            ctx = canvas.getContext("2d");
          }
          if (ctx && typeof ctx.fillRect === "function") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            const renderTask = page.render({
              canvasContext: ctx,
              viewport,
              canvas,
            });
            tasks.push(renderTask);
            try {
              await renderTask.promise;
            } catch (err) {
              const message = err instanceof Error ? err.message : "";
              if (!message.toLowerCase().includes("cancel")) {
                console.error("PDF render error:", err);
              }
            }
          }
        }
        baseWidthRef.current = widest;
      } finally {
        if (!cancelled) setRenderingPage(false);
      }
    };

    void renderAll();

    return () => {
      cancelled = true;
      for (const task of tasks) {
        try {
          task.cancel();
        } catch {
          // render already finished
        }
      }
    };
  }, [pdfDoc, numPages, effectiveScale]);

  const publishPage = useCallback((page: number) => {
    if (currentPageRef.current === page) return;
    currentPageRef.current = page;
    setCurrentPage(page);
    onPageChangeRef.current?.(page);
  }, []);

  const scrollPageIntoView = useCallback(
    (page: number, behavior: ScrollBehavior) => {
      const viewport = viewportRef.current;
      const target = pageRefs.current.get(page);
      if (!viewport || !target) return;
      const top = Math.max(
        0,
        viewport.scrollTop +
          (target.getBoundingClientRect().top - viewport.getBoundingClientRect().top)
      );
      if (typeof viewport.scrollTo === "function") {
        viewport.scrollTo({ top, behavior });
      } else {
        viewport.scrollTop = top;
      }
    },
    []
  );

  const armScrollLock = useCallback((page: number) => {
    scrollLockRef.current = page;
    if (scrollLockTimerRef.current != null) {
      window.clearTimeout(scrollLockTimerRef.current);
    }
    scrollLockTimerRef.current = window.setTimeout(() => {
      scrollLockRef.current = null;
      scrollLockTimerRef.current = null;
    }, 900);
  }, []);

  const goToPage = useCallback(
    (page: number) => {
      const target = clampPage(page, numPages);
      armScrollLock(target);
      currentPageRef.current = target;
      setCurrentPage(target);
      onPageChangeRef.current?.(target);
      scrollPageIntoView(target, "smooth");
    },
    [armScrollLock, numPages, scrollPageIntoView]
  );

  useEffect(() => {
    if (!pdfDoc || numPages < 1 || didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;
    const target = clampPage(initialPageRef.current, numPages);
    if (target <= 1) return;
    armScrollLock(target);
    currentPageRef.current = target;
    setCurrentPage(target);
    const frame = requestAnimationFrame(() => scrollPageIntoView(target, "auto"));
    return () => cancelAnimationFrame(frame);
  }, [armScrollLock, pdfDoc, numPages, scrollPageIntoView]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || numPages < 1 || typeof IntersectionObserver === "undefined") {
      return;
    }

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const page = Number((entry.target as HTMLElement).dataset.pdfPage);
          if (!page) continue;
          ratios.set(page, entry.isIntersecting ? entry.intersectionRatio : 0);
        }

        if (scrollLockRef.current != null) return;

        let bestPage = currentPageRef.current;
        let bestRatio = -1;
        for (const [page, ratio] of ratios) {
          if (ratio > bestRatio || (ratio === bestRatio && page < bestPage)) {
            bestRatio = ratio;
            bestPage = page;
          }
        }
        if (bestRatio > 0) publishPage(bestPage);
      },
      {
        root: viewport,
        threshold: [0, 0.15, 0.35, 0.55, 0.75, 1],
      }
    );

    for (const el of pageRefs.current.values()) observer.observe(el);

    const releaseLock = () => {
      const locked = scrollLockRef.current;
      if (locked == null) return;
      const target = pageRefs.current.get(locked);
      if (!target) {
        scrollLockRef.current = null;
        return;
      }
      const delta = Math.abs(
        target.getBoundingClientRect().top - viewport.getBoundingClientRect().top
      );
      if (delta < 8) scrollLockRef.current = null;
    };

    const onScrollEnd = () => {
      scrollLockRef.current = null;
    };

    viewport.addEventListener("scroll", releaseLock, { passive: true });
    viewport.addEventListener("scrollend", onScrollEnd);

    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", releaseLock);
      viewport.removeEventListener("scrollend", onScrollEnd);
    };
  }, [numPages, pdfDoc, publishPage, effectiveScale]);

  const prevPage = useCallback(
    () => goToPage(currentPageRef.current - 1),
    [goToPage]
  );
  const nextPage = useCallback(
    () => goToPage(currentPageRef.current + 1),
    [goToPage]
  );

  const zoomIn = useCallback(() => {
    setZoom((prev) => {
      const current = typeof prev === "number" ? prev : fitScale();
      return Math.min(current + ZOOM_STEP, MAX_ZOOM);
    });
  }, [fitScale]);

  const zoomOut = useCallback(() => {
    setZoom((prev) => {
      const current = typeof prev === "number" ? prev : fitScale();
      return Math.max(current - ZOOM_STEP, MIN_ZOOM);
    });
  }, [fitScale]);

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

  const zoomedIn = typeof zoom === "number";

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!zoomedIn || e.button !== 0) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const hasOverflow =
      viewport.scrollWidth > viewport.clientWidth + 1 ||
      viewport.scrollHeight > viewport.clientHeight + 1;
    if (!hasOverflow) return;
    e.preventDefault();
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
    typeof zoom === "number" ? `${Math.round(zoom * 100)}%` : "Fit";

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
      className={`pdf-page-viewer flex flex-col bg-[#525659] dark:bg-zinc-950 overflow-hidden print:hidden ${
        isOverlayFullscreen
          ? "fixed inset-0 z-50 h-screen w-screen rounded-none"
          : `rounded-xl ${className}`
      }`}
    >
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-black/10 dark:border-zinc-800 bg-white dark:bg-zinc-950">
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
            disabled={typeof zoom === "number" && zoom <= MIN_ZOOM}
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
        data-pdf-viewport
        className={`relative flex-1 min-h-0 overflow-auto overscroll-contain scroll-smooth ${
          isDragging
            ? "cursor-grabbing select-none"
            : zoomedIn
              ? "cursor-grab"
              : ""
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDragging}
        onMouseLeave={stopDragging}
      >
        {renderingPage && (
          <div className="pointer-events-none absolute right-3 top-3 z-10">
            <Loader2 className="w-4 h-4 text-white/80 animate-spin" />
          </div>
        )}
        <div className="flex w-max min-w-full flex-col items-center gap-4 px-4 py-4">
          {Array.from({ length: numPages }, (_, index) => {
            const pageNumber = index + 1;
            return (
              <div
                key={pageNumber}
                data-pdf-page={pageNumber}
                ref={(node) => {
                  if (node) pageRefs.current.set(pageNumber, node);
                  else pageRefs.current.delete(pageNumber);
                }}
                className="bg-white shadow-[0_1px_3px_rgba(0,0,0,0.18),0_8px_24px_rgba(0,0,0,0.12)]"
              >
                <canvas
                  ref={(node) => {
                    if (node) canvasRefs.current.set(pageNumber, node);
                    else canvasRefs.current.delete(pageNumber);
                  }}
                  onContextMenu={handleContextMenu}
                  draggable={false}
                  className="block bg-white select-none"
                  style={{ imageRendering: "auto" }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {numPages > 0 && (
        <div className="shrink-0 flex items-center justify-center gap-2 px-3 py-2 border-t border-black/10 dark:border-zinc-800 bg-white dark:bg-zinc-950">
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
                  aria-current={currentPage === item ? "page" : undefined}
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
