"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  Fingerprint,
  Globe,
  Lock,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { withOrgHeaders } from "@/lib/client-api";

type FileMetadata = Record<string, unknown>;

type Props = {
  documentId: string;
  organisationId: string | null;
  initialMetadata?: FileMetadata | null;
  documentInfo: {
    originalFilename: string;
    mimeType: string;
    size: number;
    contentHash?: string;
  };
};

function formatBytes(size: number): string {
  if (size < 1024) return `${size} bytes`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(2)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function CopyPill({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 px-2 py-1 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-md text-[11px] font-mono text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors group"
      title="Click to copy"
    >
      {label && <span className="text-zinc-500 dark:text-zinc-400 font-sans">{label}:</span>}
      <span className="truncate max-w-[180px]">{value}</span>
      {copied ? (
        <Check className="w-3 h-3 text-emerald-500 shrink-0" />
      ) : (
        <Copy className="w-3 h-3 text-zinc-400 group-hover:text-zinc-600 dark:group-hover:text-zinc-200 shrink-0" />
      )}
    </button>
  );
}

function Badge({ children, variant = "default" }: { children: React.ReactNode; variant?: "default" | "success" | "warning" | "danger" | "info" }) {
  const colors = {
    default: "bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700",
    success: "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800",
    warning: "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800",
    danger: "bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800",
    info: "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800",
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border ${colors[variant]}`}>
      {children}
    </span>
  );
}

function Section({
  title,
  icon: Icon,
  children,
  defaultOpen = true,
}: {
  title: string;
  icon?: typeof FileCode2;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-zinc-100 dark:border-zinc-800 last:border-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/30 -mx-4 px-4 transition-colors"
      >
        {open ? <ChevronDown className="w-4 h-4 text-zinc-400" /> : <ChevronRight className="w-4 h-4 text-zinc-400" />}
        {Icon && <Icon className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />}
        <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{title}</h3>
      </button>
      {open && <div className="pb-4">{children}</div>}
    </section>
  );
}

function MetadataRow({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="grid grid-cols-[minmax(8rem,30%)_1fr] gap-3 py-1.5 items-start">
      <span className="text-xs text-zinc-500 dark:text-zinc-400">{label}</span>
      <span className={`text-sm text-zinc-900 dark:text-zinc-100 break-words ${mono ? "font-mono text-xs" : ""}`}>
        {value}
      </span>
    </div>
  );
}

function formatDate(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string" || typeof value === "number") {
    try {
      const d = new Date(value);
      if (!isNaN(d.getTime())) return d.toLocaleString();
    } catch {}
  }
  return String(value);
}

export function FileMetadataViewer({
  documentId,
  organisationId,
  initialMetadata,
  documentInfo,
}: Props) {
  const [metadata, setMetadata] = useState<FileMetadata | null>(initialMetadata || null);
  const [loading, setLoading] = useState(!initialMetadata);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [copyAllCopied, setCopyAllCopied] = useState(false);

  const fetchMetadata = useCallback(async () => {
    if (!organisationId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/documents/${documentId}/metadata`,
        withOrgHeaders(organisationId)
      );
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 404) {
          setError("Deep metadata extraction not yet available. Basic file info shown below.");
        } else {
          throw new Error(data.error || "Failed to load metadata");
        }
        return;
      }
      setMetadata(data.fileMetadata || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load metadata");
    } finally {
      setLoading(false);
    }
  }, [documentId, organisationId]);

  useEffect(() => {
    if (initialMetadata) return;
    if (!organisationId) {
      setLoading(false);
      return;
    }
    void fetchMetadata();
  }, [fetchMetadata, initialMetadata, organisationId]);

  const handleCopyAll = async () => {
    const allData = metadata || { documentInfo };
    try {
      await navigator.clipboard.writeText(JSON.stringify(allData, null, 2));
      setCopyAllCopied(true);
      toast.success("Metadata copied");
      setTimeout(() => setCopyAllCopied(false), 2000);
    } catch {
      toast.error("Copy failed");
    }
  };

  const handleDownload = () => {
    const allData = metadata || { documentInfo };
    const blob = new Blob([JSON.stringify(allData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${documentInfo.originalFilename.replace(/\.[^/.]+$/, "")}-metadata.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hashes = metadata?.hashes as Record<string, string> | undefined;
  const pdfInfo = metadata?.pdf as Record<string, unknown> | undefined;
  const xmp = metadata?.xmp as Record<string, unknown> | undefined;
  const rawXmp = typeof xmp?.raw === "string" ? xmp.raw : null;
  const exif = metadata?.exif as Record<string, unknown> | undefined;
  const image = metadata?.image as Record<string, unknown> | undefined;
  const office = metadata?.office as Record<string, unknown> | undefined;
  const security = metadata?.security as Record<string, unknown> | undefined;

  const isEncrypted = security?.encrypted === true || pdfInfo?.encrypted === true;
  const hasSignatures = security?.hasDigitalSignatures === true || (pdfInfo?.signatures as unknown[])?.length > 0;
  const hasJavaScript = security?.hasJavaScript === true || pdfInfo?.hasJavaScript === true;
  const hasEmbeddedFiles = (pdfInfo?.embeddedFiles as unknown[])?.length > 0;
  const hasGps = exif?.GPSLatitude !== undefined || exif?.gps !== undefined;
  const eofCount = pdfInfo?.eofCount as number | undefined;

  const matchesSearch = (key: string, value: unknown): boolean => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    if (key.toLowerCase().includes(q)) return true;
    if (typeof value === "string" && value.toLowerCase().includes(q)) return true;
    if (typeof value === "number" && String(value).includes(q)) return true;
    return false;
  };

  const flattenForSearch = (obj: Record<string, unknown>, prefix = ""): Array<{ key: string; value: string }> => {
    const result: Array<{ key: string; value: string }> = [];
    for (const [k, v] of Object.entries(obj)) {
      const fullKey = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        result.push(...flattenForSearch(v as Record<string, unknown>, fullKey));
      } else {
        result.push({ key: fullKey, value: v === null || v === undefined ? "" : String(v) });
      }
    }
    return result;
  };

  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950/60 overflow-hidden">
      {/* Header */}
      <div className="flex flex-col gap-3 px-4 py-4 border-b border-zinc-100 dark:border-zinc-800">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Fingerprint className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
              File Metadata & Integrity
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              {copyAllCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              Copy All
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8]"
            >
              <Download className="w-3.5 h-3.5" />
              Download JSON
            </button>
            {!loading && (
              <button
                type="button"
                onClick={() => void fetchMetadata()}
                className="p-1.5 text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md"
                title="Refresh metadata"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
          <input
            type="text"
            placeholder="Search metadata…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:border-[#2563eb]"
          />
        </div>
      </div>

      <div className="p-4 max-h-[70vh] overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-zinc-500">
            <Loader2 className="w-5 h-5 animate-spin" />
            Extracting metadata…
          </div>
        ) : (
          <>
            {/* Top Summary Strip */}
            <div className="bg-zinc-50 dark:bg-zinc-900/50 rounded-xl p-4 mb-4">
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                <div>
                  <span className="text-[10px] uppercase tracking-wide text-zinc-400 font-medium">Filename</span>
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate" title={documentInfo.originalFilename}>
                    {documentInfo.originalFilename}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wide text-zinc-400 font-medium">Type</span>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300">{documentInfo.mimeType}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wide text-zinc-400 font-medium">Size</span>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300">
                    {formatBytes(documentInfo.size)} <span className="text-zinc-400">({documentInfo.size.toLocaleString()} bytes)</span>
                  </p>
                </div>
                {Boolean(pdfInfo?.pageCount || image?.width) && (
                  <div>
                    <span className="text-[10px] uppercase tracking-wide text-zinc-400 font-medium">
                      {pdfInfo?.pageCount ? "Pages" : "Dimensions"}
                    </span>
                    <p className="text-sm text-zinc-700 dark:text-zinc-300">
                      {pdfInfo?.pageCount ? `${String(pdfInfo.pageCount)} pages` : `${String(image?.width)} × ${String(image?.height)} px`}
                    </p>
                  </div>
                )}
              </div>

              {/* Hashes */}
              {(hashes || documentInfo.contentHash) && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {hashes?.sha256 && <CopyPill label="SHA-256" value={hashes.sha256} />}
                  {hashes?.sha1 && <CopyPill label="SHA-1" value={hashes.sha1} />}
                  {hashes?.md5 && <CopyPill label="MD5" value={hashes.md5} />}
                  {!hashes && documentInfo.contentHash && (
                    <CopyPill label="Hash" value={documentInfo.contentHash} />
                  )}
                </div>
              )}

              {/* Security Badges */}
              <div className="flex flex-wrap gap-2">
                {isEncrypted ? (
                  <Badge variant="warning">
                    <Lock className="w-3 h-3" /> Encrypted
                  </Badge>
                ) : (
                  <Badge variant="success">
                    <Unlock className="w-3 h-3" /> Unencrypted
                  </Badge>
                )}
                {hasSignatures ? (
                  <Badge variant="success">
                    <ShieldCheck className="w-3 h-3" /> Digital Signatures
                  </Badge>
                ) : (
                  <Badge variant="default">
                    <Shield className="w-3 h-3" /> No Signatures
                  </Badge>
                )}
                {hasJavaScript && (
                  <Badge variant="danger">
                    <ShieldAlert className="w-3 h-3" /> JavaScript
                  </Badge>
                )}
                {hasEmbeddedFiles && (
                  <Badge variant="warning">
                    <FileCode2 className="w-3 h-3" /> Embedded Files
                  </Badge>
                )}
                {hasGps && (
                  <Badge variant="info">
                    <Globe className="w-3 h-3" /> GPS Location
                  </Badge>
                )}
                {eofCount && eofCount > 1 && (
                  <Badge variant="warning">
                    Incremental Updates ({eofCount} %%EOF)
                  </Badge>
                )}
              </div>
            </div>

            {error && (
              <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-4 py-3 mb-4 text-sm text-amber-700 dark:text-amber-400">
                {error}
              </div>
            )}

            {/* Sections */}
            {pdfInfo && Object.keys(pdfInfo).some((k) => matchesSearch(k, pdfInfo[k])) && (
              <Section title="Document Properties" icon={FileCode2}>
                <div className="space-y-1">
                  <MetadataRow label="PDF Version" value={pdfInfo.version as string} mono />
                  <MetadataRow label="Title" value={pdfInfo.title as string} />
                  <MetadataRow label="Author" value={pdfInfo.author as string} />
                  <MetadataRow label="Subject" value={pdfInfo.subject as string} />
                  <MetadataRow label="Keywords" value={pdfInfo.keywords as string} />
                  <MetadataRow label="Creator" value={pdfInfo.creator as string} />
                  <MetadataRow label="Producer" value={pdfInfo.producer as string} />
                  <MetadataRow label="Created" value={formatDate(pdfInfo.creationDate)} />
                  <MetadataRow label="Modified" value={formatDate(pdfInfo.modificationDate)} />
                  <MetadataRow label="Linearized" value={pdfInfo.linearized ? "Yes (Fast Web View)" : "No"} />
                  <MetadataRow label="Tagged" value={pdfInfo.tagged ? "Yes" : "No"} />
                  {Boolean(pdfInfo.permissions && typeof pdfInfo.permissions === "object") && (
                    <MetadataRow
                      label="Permissions"
                      value={
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(pdfInfo.permissions as Record<string, unknown>).map(([k, v]) => (
                            <Badge key={k} variant={Boolean(v) ? "success" : "default"}>
                              {k}: {Boolean(v) ? "Yes" : "No"}
                            </Badge>
                          ))}
                        </div>
                      }
                    />
                  )}
                  {(pdfInfo.fonts as string[])?.length > 0 && (
                    <MetadataRow
                      label="Fonts"
                      value={
                        <div className="flex flex-wrap gap-1">
                          {(pdfInfo.fonts as string[]).map((font, i) => (
                            <span key={i} className="px-1.5 py-0.5 text-[10px] bg-zinc-100 dark:bg-zinc-800 rounded">
                              {font}
                            </span>
                          ))}
                        </div>
                      }
                    />
                  )}
                </div>
              </Section>
            )}

            {xmp && Object.keys(xmp).length > 0 && (
              <Section title="XMP & Edit History" defaultOpen={false}>
                <div className="space-y-1">
                  <MetadataRow label="Creator Tool" value={xmp.creatorTool as string} />
                  <MetadataRow label="Document ID" value={xmp.documentID as string} mono />
                  <MetadataRow label="Instance ID" value={xmp.instanceID as string} mono />
                  <MetadataRow label="Create Date" value={formatDate(xmp.createDate)} />
                  <MetadataRow label="Modify Date" value={formatDate(xmp.modifyDate)} />
                  <MetadataRow label="Metadata Date" value={formatDate(xmp.metadataDate)} />
                  {(xmp.history as Array<Record<string, unknown>>)?.length > 0 && (
                    <MetadataRow
                      label="Edit History"
                      value={
                        <div className="space-y-1">
                          {(xmp.history as Array<Record<string, unknown>>).slice(0, 10).map((entry, i) => (
                            <div key={i} className="text-xs text-zinc-600 dark:text-zinc-400">
                              {formatDate(entry.when)} — {entry.action as string} ({entry.softwareAgent as string})
                            </div>
                          ))}
                        </div>
                      }
                    />
                  )}
                  {rawXmp && (
                    <MetadataRow
                      label="Raw XMP"
                      value={
                        <details className="text-xs">
                          <summary className="cursor-pointer text-[#2563eb]">View raw XMP XML</summary>
                          <pre className="mt-2 p-2 bg-zinc-100 dark:bg-zinc-900 rounded overflow-x-auto text-[10px]">
                            {rawXmp}
                          </pre>
                        </details>
                      }
                    />
                  )}
                </div>
              </Section>
            )}

            {(exif || image) && (
              <Section title="Image & EXIF" defaultOpen={false}>
                <div className="space-y-1">
                  {image && (
                    <>
                      <MetadataRow label="Dimensions" value={`${image.width} × ${image.height} px`} />
                      <MetadataRow label="Color Space" value={image.colorSpace as string} />
                      <MetadataRow label="Bit Depth" value={image.bitDepth as string} />
                      <MetadataRow label="DPI" value={image.dpi ? `${image.dpi}` : undefined} />
                    </>
                  )}
                  {exif && (
                    <>
                      <MetadataRow label="Camera Make" value={exif.Make as string} />
                      <MetadataRow label="Camera Model" value={exif.Model as string} />
                      <MetadataRow label="Software" value={exif.Software as string} />
                      <MetadataRow label="Date Taken" value={formatDate(exif.DateTimeOriginal || exif.DateTime)} />
                      <MetadataRow label="Orientation" value={exif.Orientation as string} />
                      <MetadataRow label="ISO" value={exif.ISO as string} />
                      <MetadataRow label="Exposure" value={exif.ExposureTime as string} />
                      <MetadataRow label="F-Stop" value={exif.FNumber as string} />
                      {Boolean(exif.GPSLatitude || exif.gps) && (
                        <MetadataRow
                          label="GPS Coordinates"
                          value={
                            <span className="flex items-center gap-2">
                              <Globe className="w-3.5 h-3.5 text-blue-500" />
                              {exif.GPSLatitude as string}, {exif.GPSLongitude as string}
                            </span>
                          }
                        />
                      )}
                    </>
                  )}
                </div>
              </Section>
            )}

            {office && Object.keys(office).length > 0 && (
              <Section title="Office Document Properties" defaultOpen={false}>
                <div className="space-y-1">
                  <MetadataRow label="Title" value={office.title as string} />
                  <MetadataRow label="Creator" value={office.creator as string} />
                  <MetadataRow label="Last Modified By" value={office.lastModifiedBy as string} />
                  <MetadataRow label="Created" value={formatDate(office.created)} />
                  <MetadataRow label="Modified" value={formatDate(office.modified)} />
                  <MetadataRow label="Revision" value={office.revision as string} />
                  <MetadataRow label="Application" value={office.application as string} />
                  <MetadataRow label="Company" value={office.company as string} />
                  <MetadataRow label="Pages" value={office.pages as string} />
                  <MetadataRow label="Words" value={office.words as string} />
                </div>
              </Section>
            )}

            {/* Raw Metadata */}
            {metadata && (
              <Section title="Raw Extracted Metadata" defaultOpen={false}>
                <div className="space-y-2">
                  {searchQuery ? (
                    flattenForSearch(metadata)
                      .filter((item) => matchesSearch(item.key, item.value))
                      .map((item) => (
                        <div key={item.key} className="flex gap-2 text-xs">
                          <span className="text-zinc-500 dark:text-zinc-400 shrink-0">{item.key}:</span>
                          <span className="text-zinc-800 dark:text-zinc-200 break-all">{item.value || "—"}</span>
                        </div>
                      ))
                  ) : (
                    <pre className="p-3 bg-zinc-100 dark:bg-zinc-900 rounded-lg overflow-x-auto text-[11px] font-mono text-zinc-800 dark:text-zinc-200 max-h-96">
                      {JSON.stringify(metadata, null, 2)}
                    </pre>
                  )}
                </div>
              </Section>
            )}

            {!metadata && !error && (
              <div className="text-center py-8 text-sm text-zinc-500">
                <FileCode2 className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>No detailed metadata available</p>
                <p className="text-xs mt-1">Basic file information shown above</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
