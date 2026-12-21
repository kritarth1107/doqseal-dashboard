"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Shield,
  Trash2,
  Download,
  FileText,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  HelpCircle,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/AuthProvider";
import { withOrgHeaders } from "@/lib/client-api";
import { Shimmer } from "@/components/ui/Shimmer";

type PrivacyStats = {
  documents?: number;
  originalsStored?: number;
  originalsPurged?: number;
  expiringIn30Days?: number;
  keepForever?: number;
  lastPurgeAt?: string | null;
  defaultKeepForever?: boolean;
  defaultRetentionDays?: number;
};

type AuditEvent = {
  eventId: string;
  action: string;
  actorEmail?: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
};

export function PrivacySettings() {
  const { activeOrgId, activeOrg } = useAuth();
  const isAdmin = activeOrg?.role === "owner" || activeOrg?.role === "admin";

  const [stats, setStats] = useState<PrivacyStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [purging, setPurging] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [keepForever, setKeepForever] = useState(false);
  const [retentionDays, setRetentionDays] = useState(90);

  const [erasureEmail, setErasureEmail] = useState("");
  const [erasureConfirm, setErasureConfirm] = useState("");
  const [erasing, setErasing] = useState(false);
  const [erasureResult, setErasureResult] = useState<{
    anonymizedEvents?: number;
    removedMemberships?: number;
  } | null>(null);

  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);

  const loadPrivacy = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/organisations/${activeOrgId}/privacy`,
        withOrgHeaders(activeOrgId)
      );
      const data = await res.json();
      if (res.ok && data.privacy) {
        setStats(data.privacy);
        setKeepForever(data.privacy.defaultKeepForever ?? false);
        setRetentionDays(data.privacy.defaultRetentionDays ?? 90);
      }
    } catch {
      toast.error("Failed to load privacy settings");
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  const loadAuditEvents = useCallback(async () => {
    if (!activeOrgId) return;
    try {
      const res = await fetch(
        `/api/organisations/${activeOrgId}/audit-events?limit=10`,
        withOrgHeaders(activeOrgId)
      );
      const data = await res.json();
      if (res.ok && data.events) {
        setAuditEvents(data.events);
      }
    } catch {
      /* Fail silently */
    }
  }, [activeOrgId]);

  useEffect(() => {
    void loadPrivacy();
    void loadAuditEvents();
  }, [loadPrivacy, loadAuditEvents]);

  const saveRetention = async () => {
    if (!activeOrgId || !isAdmin) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/organisations/${activeOrgId}/privacy`,
        withOrgHeaders(activeOrgId, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            defaultKeepForever: keepForever,
            defaultRetentionDays: keepForever ? null : Math.max(15, retentionDays),
          }),
        })
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      toast.success("Retention policy updated");
      void loadPrivacy();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const purgeExpired = async () => {
    if (!activeOrgId || !isAdmin) return;
    if (!window.confirm("Purge all expired document originals now? This cannot be undone.")) {
      return;
    }
    setPurging(true);
    try {
      const res = await fetch(
        `/api/organisations/${activeOrgId}/privacy/purge-expired`,
        withOrgHeaders(activeOrgId, { method: "POST" })
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Purge failed");
      toast.success(`Purged ${data.result?.purgedCount ?? 0} expired originals`);
      void loadPrivacy();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Purge failed");
    } finally {
      setPurging(false);
    }
  };

  const exportData = async () => {
    if (!activeOrgId || !isAdmin) return;
    setExporting(true);
    try {
      const res = await fetch(
        `/api/organisations/${activeOrgId}/privacy/export`,
        withOrgHeaders(activeOrgId)
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `organisation-${activeOrgId}-export.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Export downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const eraseDataSubject = async () => {
    if (!activeOrgId || !isAdmin) return;
    if (erasureConfirm !== "DELETE") {
      toast.error('Type "DELETE" to confirm');
      return;
    }
    if (!erasureEmail.trim()) {
      toast.error("Enter an email address");
      return;
    }
    setErasing(true);
    setErasureResult(null);
    try {
      const res = await fetch(
        `/api/organisations/${activeOrgId}/data-subject/${encodeURIComponent(erasureEmail.trim())}`,
        withOrgHeaders(activeOrgId, { method: "DELETE" })
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erasure failed");
      setErasureResult(data.result || {});
      setErasureEmail("");
      setErasureConfirm("");
      toast.success("Data subject erased");
      void loadAuditEvents();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erasure failed");
    } finally {
      setErasing(false);
    }
  };

  const formatDate = (iso: string | null | undefined) => {
    if (!iso) return "Never";
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        dateStyle: "medium",
      });
    } catch {
      return iso;
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-6 animate-in fade-in duration-300">
        <Shimmer className="h-8 w-48 rounded" />
        <Shimmer className="h-32 w-full rounded-xl" />
        <Shimmer className="h-32 w-full rounded-xl" />
        <Shimmer className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-10 animate-in fade-in duration-300">
      {!isAdmin && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-100">
          <HelpCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium">Read-only view</p>
            <p className="text-xs mt-0.5 opacity-80">
              Only organisation owners and admins can modify privacy settings.
            </p>
          </div>
        </div>
      )}

      <section className="flex flex-col gap-6">
        <h2 className="text-base font-semibold text-black dark:text-slate-100 border-b border-gray-200 dark:border-zinc-800 pb-2">
          Document Retention Policy
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard label="Documents" value={stats?.documents} icon={FileText} />
          <StatCard label="Originals stored" value={stats?.originalsStored} icon={Shield} />
          <StatCard label="Originals purged" value={stats?.originalsPurged} icon={Trash2} />
          <StatCard
            label="Expiring in 30 days"
            value={stats?.expiringIn30Days}
            icon={Clock}
            warn={(stats?.expiringIn30Days ?? 0) > 0}
          />
        </div>

        <div className="flex flex-col gap-4 p-5 bg-white dark:bg-zinc-900 rounded-xl border border-gray-200 dark:border-zinc-800">
          <label className="flex items-center gap-3 text-sm text-black dark:text-slate-100">
            <input
              type="checkbox"
              checked={keepForever}
              onChange={(e) => setKeepForever(e.target.checked)}
              disabled={!isAdmin}
              className="rounded border-gray-300 dark:border-zinc-600"
            />
            Keep originals forever (no automatic purge)
          </label>

          {!keepForever && (
            <label className="flex flex-col sm:flex-row sm:items-center gap-2 text-sm text-black dark:text-slate-100">
              <span>Auto-delete after</span>
              <input
                type="number"
                min={15}
                max={3650}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                disabled={!isAdmin}
                className="w-24 px-3 py-2 border border-gray-200 dark:border-zinc-700 rounded-lg text-sm bg-white dark:bg-zinc-800 disabled:opacity-50"
              />
              <span>days (minimum 15)</span>
            </label>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              disabled={saving || !isAdmin}
              onClick={() => void saveRetention()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#2563eb] rounded-lg hover:bg-[#1d4ed8] disabled:opacity-50 transition-colors"
            >
              {saving ? "Saving…" : "Save retention policy"}
            </button>
            <span className="text-xs text-gray-500 dark:text-slate-400">
              Last purge: {formatDate(stats?.lastPurgeAt)}
            </span>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold text-black dark:text-slate-100 border-b border-gray-200 dark:border-zinc-800 pb-2">
          Purge Expired Originals
        </h2>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Run a manual purge to delete all document originals that have passed their retention date.
        </p>
        <button
          type="button"
          disabled={purging || !isAdmin}
          onClick={() => void purgeExpired()}
          className="w-fit inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-600 bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-800/50 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 transition-colors"
        >
          {purging ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
          {purging ? "Purging…" : "Purge expired now"}
        </button>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold text-black dark:text-slate-100 border-b border-gray-200 dark:border-zinc-800 pb-2">
          Organisation Data Export
        </h2>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Download a JSON export of your organisation&apos;s data for portability or compliance purposes.
        </p>
        <button
          type="button"
          disabled={exporting || !isAdmin}
          onClick={() => void exportData()}
          className="w-fit inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-black dark:text-slate-100 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors shadow-sm"
        >
          {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {exporting ? "Exporting…" : "Export organisation data"}
        </button>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold text-black dark:text-slate-100 border-b border-gray-200 dark:border-zinc-800 pb-2">
          DPDP Data-Subject Erasure
        </h2>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Anonymize a data subject&apos;s records (audit events, memberships) under DPDP erasure requests.
        </p>

        <div className="flex flex-col gap-3 p-5 bg-white dark:bg-zinc-900 rounded-xl border border-gray-200 dark:border-zinc-800">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-gray-600 dark:text-slate-400">
              Data subject email
            </span>
            <input
              type="email"
              value={erasureEmail}
              onChange={(e) => setErasureEmail(e.target.value)}
              disabled={!isAdmin}
              placeholder="user@example.com"
              className="w-full max-w-md px-3 py-2 border border-gray-200 dark:border-zinc-700 rounded-lg text-sm bg-white dark:bg-zinc-800 disabled:opacity-50"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-gray-600 dark:text-slate-400">
              Type <strong>DELETE</strong> to confirm
            </span>
            <input
              type="text"
              value={erasureConfirm}
              onChange={(e) => setErasureConfirm(e.target.value)}
              disabled={!isAdmin}
              placeholder="DELETE"
              className="w-full max-w-md px-3 py-2 border border-gray-200 dark:border-zinc-700 rounded-lg text-sm bg-white dark:bg-zinc-800 disabled:opacity-50"
            />
          </label>
          <button
            type="button"
            disabled={erasing || !isAdmin || erasureConfirm !== "DELETE"}
            onClick={() => void eraseDataSubject()}
            className="w-fit inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-600 bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-800/50 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 transition-colors"
          >
            {erasing ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
            {erasing ? "Erasing…" : "Erase data subject"}
          </button>
          {erasureResult && (
            <div className="flex items-start gap-2 mt-2 text-sm text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Anonymized {erasureResult.anonymizedEvents ?? 0} events, removed{" "}
                {erasureResult.removedMemberships ?? 0} memberships.
              </span>
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-zinc-800 pb-2">
          <h2 className="text-base font-semibold text-black dark:text-slate-100">
            Recent Privacy & Audit Activity
          </h2>
          <button
            type="button"
            onClick={() => void loadAuditEvents()}
            className="p-1.5 text-gray-400 hover:text-black dark:hover:text-white transition-colors"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {auditEvents.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-slate-400">No recent activity.</p>
        ) : (
          <ul className="space-y-2">
            {auditEvents.map((event) => (
              <li
                key={event.eventId}
                className="flex items-start gap-3 text-sm text-gray-600 dark:text-slate-400"
              >
                <span className="text-xs text-gray-400 dark:text-slate-500 w-24 shrink-0">
                  {formatDate(event.createdAt)}
                </span>
                <span className="text-black dark:text-slate-200 font-medium">{event.action}</span>
                {event.actorEmail && (
                  <span className="text-gray-400 dark:text-slate-500 truncate">{event.actorEmail}</span>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-4 text-xs text-gray-500 dark:text-slate-400 pt-2">
          <Link
            href="/analytics/audit-logs"
            className="inline-flex items-center gap-1 text-[#2563eb] hover:underline"
          >
            View full audit logs <ExternalLink className="w-3 h-3" />
          </Link>
          <Link
            href="/legal/data-processing-agreement"
            className="inline-flex items-center gap-1 hover:text-black dark:hover:text-white"
          >
            Data Processing Agreement <ExternalLink className="w-3 h-3" />
          </Link>
          <Link
            href="/legal/privacy-policy"
            className="inline-flex items-center gap-1 hover:text-black dark:hover:text-white"
          >
            Privacy Policy <ExternalLink className="w-3 h-3" />
          </Link>
        </div>
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  warn,
}: {
  label: string;
  value?: number;
  icon: typeof FileText;
  warn?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-1 p-4 rounded-xl border ${
        warn
          ? "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50"
          : "bg-white dark:bg-zinc-900 border-gray-200 dark:border-zinc-800"
      }`}
    >
      <div className="flex items-center gap-2">
        <Icon
          className={`w-4 h-4 ${warn ? "text-amber-600" : "text-gray-400 dark:text-slate-500"}`}
        />
        <span className="text-xs text-gray-500 dark:text-slate-400">{label}</span>
      </div>
      <span
        className={`text-xl font-semibold ${
          warn ? "text-amber-700 dark:text-amber-400" : "text-black dark:text-slate-100"
        }`}
      >
        {value ?? "—"}
      </span>
    </div>
  );
}
