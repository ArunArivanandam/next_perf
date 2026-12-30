"use client";

import React, { useMemo, useState } from "react";
import {
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Video,
  X,
} from "lucide-react";
import type { AuditResult, OutreachStatus, ProspectRecord, Strategy } from "@/lib/audit/types";
import { upsertLocalProspectFromAudit } from "@/lib/storage/client-prospects";

interface ProspectTrackerProps {
  prospects: ProspectRecord[];
  onRefresh: () => Promise<void>;
  onSelectAudit: (audit: AuditResult) => void;
  onOpenTeardown: (audit: AuditResult) => void;
  onOpenProposal: (prospect: ProspectRecord) => void;
  onUpdateProspect: (id: string, updates: Partial<ProspectRecord>) => Promise<void>;
  onDeleteProspect: (id: string) => Promise<void>;
  psiApiKey: string;
  strategy: Strategy;
}

const OUTREACH_STATUSES: OutreachStatus[] = [
  "New",
  "Profiled",
  "Teardown Sent",
  "Follow-up #1",
  "Follow-up #2",
  "Replied",
  "Call Booked",
  "Client",
];

function fmtMs(val: number | null): string {
  if (val === null || val === undefined) return "—";
  return val >= 1000 ? `${(val / 1000).toFixed(2)}s` : `${Math.round(val)}ms`;
}

export function ProspectTracker({
  prospects,
  onRefresh,
  onSelectAudit,
  onOpenTeardown,
  onOpenProposal,
  onUpdateProspect,
  onDeleteProspect,
  psiApiKey,
  strategy,
}: ProspectTrackerProps) {
  const [batchOpen, setBatchOpen] = useState(prospects.length === 0);
  const [batchInput, setBatchInput] = useState("");
  const [fastMode, setFastMode] = useState(true);
  const [runningBatch, setRunningBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
    currentUrl: string;
  } | null>(null);
  const [filter, setFilter] = useState<"all" | "nextjs" | "failing" | "prime">("all");
  const [sortBy, setSortBy] = useState<"lcp" | "inp" | "ttfb" | "recent">("lcp");
  const [reauditingId, setReauditingId] = useState<string | null>(null);

  const handleBatchScreen = async () => {
    const urls = batchInput
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter((u) => u.length > 3);

    if (urls.length === 0) return;

    setRunningBatch(true);
    setBatchProgress({ done: 0, total: urls.length, currentUrl: urls[0] });

    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      setBatchProgress({ done: i, total: urls.length, currentUrl: url });
      try {
        const res = await fetch("/api/audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url,
            strategy,
            psiApiKey: psiApiKey || undefined,
            skipPsi: fastMode,
            saveToProspects: true,
          }),
        });
        if (res.ok) {
          const audit = (await res.json()) as AuditResult;
          upsertLocalProspectFromAudit(audit);
        }
      } catch {
        // Continue screening remaining URLs
      }
    }

    setBatchProgress({ done: urls.length, total: urls.length, currentUrl: "Complete" });
    await onRefresh();
    setBatchInput("");
    setRunningBatch(false);
    setTimeout(() => setBatchProgress(null), 2500);
  };

  const handleReaudit = async (prospect: ProspectRecord) => {
    setReauditingId(prospect.id);
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: prospect.url,
          strategy,
          psiApiKey: psiApiKey || undefined,
          skipPsi: false,
          saveToProspects: true,
        }),
      });
      if (res.ok) {
        const audit = (await res.json()) as AuditResult;
        upsertLocalProspectFromAudit(audit);
        await onRefresh();
      }
    } finally {
      setReauditingId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Company",
      "Origin",
      "Next.js",
      "Router",
      "p75 LCP (ms)",
      "p75 INP (ms)",
      "p75 CLS",
      "Live TTFB (ms)",
      "CWV Pass",
      "Lead Grade",
      "Top Bottleneck",
      "Vertical",
      "Est Monthly Rev ($)",
      "Outreach Status",
      "Last Audited",
    ];
    const rows = prospects.map((p) => [
      p.companyName,
      p.origin,
      p.isNextJs ? "Yes" : "No",
      p.routerType,
      p.p75LcpMs ?? "",
      p.p75InpMs ?? "",
      p.p75Cls ?? "",
      p.measuredTtfbMs,
      p.cwvPass === null ? "Unknown" : p.cwvPass ? "Pass" : "Fail",
      p.opportunityGrade,
      p.topBottleneck,
      p.vertical,
      p.estMonthlyRevenueUsd,
      p.outreachStatus,
      p.lastAuditedAt,
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nextperf-prospects-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredProspects = useMemo(() => {
    let list = [...prospects];
    if (filter === "nextjs") list = list.filter((p) => p.isNextJs);
    if (filter === "failing")
      list = list.filter(
        (p) =>
          p.cwvPass === false ||
          (p.p75LcpMs !== null && p.p75LcpMs > 2500) ||
          (p.p75InpMs !== null && p.p75InpMs > 200) ||
          p.measuredTtfbMs > 800,
      );
    if (filter === "prime") list = list.filter((p) => p.opportunityGrade.startsWith("A"));

    list.sort((a, b) => {
      if (sortBy === "lcp") return (b.p75LcpMs ?? -1) - (a.p75LcpMs ?? -1);
      if (sortBy === "inp") return (b.p75InpMs ?? -1) - (a.p75InpMs ?? -1);
      if (sortBy === "ttfb") return b.measuredTtfbMs - a.measuredTtfbMs;
      return new Date(b.lastAuditedAt).getTime() - new Date(a.lastAuditedAt).getTime();
    });
    return list;
  }, [prospects, filter, sortBy]);

  const stats = useMemo(() => {
    const nextjsCount = prospects.filter((p) => p.isNextJs).length;
    const primeCount = prospects.filter((p) => p.opportunityGrade.startsWith("A")).length;
    const teardownsSent = prospects.filter((p) =>
      ["Teardown Sent", "Follow-up #1", "Follow-up #2", "Replied", "Call Booked", "Client"].includes(
        p.outreachStatus,
      ),
    ).length;
    return { total: prospects.length, nextjsCount, primeCount, teardownsSent };
  }, [prospects]);

  return (
    <div className="space-y-6">
      {/* Unified KPI Band */}
      <section className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <div className="grid divide-y divide-[var(--border)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
          <div className="p-4">
            <div className="text-[11px] text-[var(--fg-muted)]">Tracked Sites</div>
            <div className="tabular mt-1 font-mono text-2xl font-semibold text-[var(--fg)]">
              {stats.total}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-[var(--fg-muted)]">Confirmed Next.js</div>
            <div className="tabular mt-1 font-mono text-2xl font-semibold text-[var(--fg)]">
              {stats.nextjsCount}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-[var(--fg-muted)]">Grade A Leads</div>
            <div className="tabular mt-1 font-mono text-2xl font-semibold text-[var(--fg)]">
              {stats.primeCount}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-[var(--fg-muted)]">Outreach Sent</div>
            <div className="tabular mt-1 font-mono text-2xl font-semibold text-[var(--fg)]">
              {stats.teardownsSent}
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible Batch URL Screener */}
      {batchOpen && (
        <section className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-[var(--fg)]">
                Batch Screener
              </h3>
              <p className="text-xs text-[var(--fg-secondary)]">
                Paste URLs (one per line or comma-separated) to detect Next.js, cache headers,
                payloads, and Core Web Vitals.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--fg-secondary)]">
                <input
                  type="checkbox"
                  checked={fastMode}
                  onChange={(e) => setFastMode(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
                <span>Skip Lighthouse lab run</span>
              </label>
              {prospects.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBatchOpen(false)}
                  aria-label="Close batch screener"
                  className="rounded p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--fg)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="p-5">
            <textarea
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              rows={3}
              placeholder={"https://vercel.com\nhttps://cal.com\nhttps://linear.app"}
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleBatchScreen}
                  disabled={runningBatch || !batchInput.trim()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
                >
                  {runningBatch ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Screening
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" />
                      Screen &amp; Save Batch
                    </>
                  )}
                </button>
                {batchProgress && (
                  <span className="tabular text-xs text-[var(--fg-secondary)]">
                    {batchProgress.done}/{batchProgress.total} ·{" "}
                    <span className="font-mono text-[var(--fg)]">{batchProgress.currentUrl}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Prospects Table */}
      <section className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3">
          <div className="inline-flex rounded-md bg-[var(--surface-subtle)] p-0.5">
            {(
              [
                ["all", "All"],
                ["nextjs", "Next.js"],
                ["failing", "Failing CWV"],
                ["prime", "Grade A"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  filter === key
                    ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                    : "text-[var(--fg-secondary)] hover:text-[var(--fg)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort prospects"
              className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
            >
              <option value="lcp">Sort: Worst LCP</option>
              <option value="inp">Sort: Worst INP / TBT</option>
              <option value="ttfb">Sort: Highest TTFB</option>
              <option value="recent">Sort: Most Recent</option>
            </select>

            {!batchOpen && (
              <button
                type="button"
                onClick={() => setBatchOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Batch Screen
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={prospects.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--fg-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
        </div>

        {filteredProspects.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-[var(--fg-muted)]">
            No matching prospects yet. Audit a site or paste URLs into the Batch Screener to build
            your pipeline.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[10px] uppercase tracking-[0.06em] text-[var(--fg-muted)]">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Site</th>
                  <th className="px-3 py-2.5 font-medium">Stack</th>
                  <th className="px-3 py-2.5 font-medium">LCP</th>
                  <th className="px-3 py-2.5 font-medium">INP / TBT</th>
                  <th className="px-3 py-2.5 font-medium">TTFB</th>
                  <th className="px-3 py-2.5 font-medium">Grade &amp; Primary Issue</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-5 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredProspects.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-[var(--surface-hover)]">
                    <td className="px-5 py-3">
                      <div className="font-medium text-[var(--fg)]">{p.companyName}</div>
                      <div className="font-mono text-[11px] text-[var(--fg-muted)]">{p.origin}</div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-mono text-[11px] text-[var(--fg-secondary)]">
                        {p.isNextJs ? p.routerType : "non-next"}
                      </span>
                    </td>
                    <td
                      className={`tabular px-3 py-3 font-mono font-medium ${
                        p.p75LcpMs !== null && p.p75LcpMs > 4000
                          ? "text-[var(--bad)]"
                          : p.p75LcpMs !== null && p.p75LcpMs > 2500
                            ? "text-[var(--warn)]"
                            : "text-[var(--fg)]"
                      }`}
                    >
                      {fmtMs(p.p75LcpMs)}
                    </td>
                    <td
                      className={`tabular px-3 py-3 font-mono font-medium ${
                        p.p75InpMs !== null && p.p75InpMs > 500
                          ? "text-[var(--bad)]"
                          : p.p75InpMs !== null && p.p75InpMs > 200
                            ? "text-[var(--warn)]"
                            : "text-[var(--fg)]"
                      }`}
                    >
                      {fmtMs(p.p75InpMs)}
                    </td>
                    <td
                      className={`tabular px-3 py-3 font-mono ${
                        p.measuredTtfbMs > 800 ? "text-[var(--warn)]" : "text-[var(--fg-secondary)]"
                      }`}
                    >
                      {fmtMs(p.measuredTtfbMs)}
                    </td>
                    <td className="max-w-[240px] px-3 py-3">
                      <div className="font-mono text-[11px] font-medium text-[var(--fg)]">
                        {p.opportunityGrade}
                      </div>
                      <div
                        className="truncate text-[11px] text-[var(--fg-secondary)]"
                        title={p.topBottleneck}
                      >
                        {p.topBottleneck}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <select
                        value={p.outreachStatus}
                        onChange={(e) =>
                          onUpdateProspect(p.id, {
                            outreachStatus: e.target.value as OutreachStatus,
                          })
                        }
                        className="h-7 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
                      >
                        {OUTREACH_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-0.5">
                        {p.latestAudit && (
                          <>
                            <button
                              type="button"
                              onClick={() => onSelectAudit(p.latestAudit!)}
                              className="rounded p-1.5 text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
                              title="Inspect full audit"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenTeardown(p.latestAudit!)}
                              className="rounded p-1.5 text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
                              title="Open teardown script"
                            >
                              <Video className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenProposal(p)}
                          className="rounded p-1.5 text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
                          title="Build ROI proposal"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReaudit(p)}
                          disabled={reauditingId === p.id}
                          className="rounded p-1.5 text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)] disabled:opacity-40"
                          title="Run full PSI + CrUX re-audit"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${reauditingId === p.id ? "animate-spin" : ""}`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProspect(p.id)}
                          className="rounded p-1.5 text-[var(--fg-muted)] transition-colors hover:bg-[var(--bad-bg)] hover:text-[var(--bad)]"
                          title="Delete prospect"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
