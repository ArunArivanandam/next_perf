"use client";

import React, { useMemo, useState } from "react";
import {
  DollarSign,
  Download,
  Eye,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  Video,
  Zap,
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
      {/* Playbook Week 1 Scoreboard */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="text-xs text-zinc-400">Sites in Database</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{stats.total}</span>
            <span className="text-xs text-zinc-500">/ 50 Week 1 target</span>
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="text-xs text-zinc-400">Confirmed Next.js</div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">{stats.nextjsCount}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="text-xs text-zinc-400">Grade A Prime Leads</div>
          <div className="mt-1 text-2xl font-bold text-amber-400">{stats.primeCount}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="text-xs text-zinc-400">Teardowns Sent</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-sky-400">{stats.teardownsSent}</span>
            <span className="text-xs text-zinc-500">/ 15 Week 4 gate</span>
          </div>
        </div>
      </div>

      {/* Batch URL Screener */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Batch Prospect Screener (Week 1 50-Site Database Builder)
            </h3>
            <p className="text-xs text-zinc-400">
              Paste URLs (one per line) from YC, BuiltWith, Vercel Showcase, or job boards. Detects
              Next.js, cache headers, payloads, and CWV automatically.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={fastMode}
              onChange={(e) => setFastMode(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 text-emerald-500"
            />
            Fast mode (Live Next.js + CrUX; skip slow Lighthouse lab run)
          </label>
        </div>

        <textarea
          value={batchInput}
          onChange={(e) => setBatchInput(e.target.value)}
          rows={3}
          placeholder={"https://vercel.com\nhttps://cal.com\nhttps://linear.app"}
          className="mt-3 w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={handleBatchScreen}
              disabled={runningBatch || !batchInput.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {runningBatch ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Screening...
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Screen & Save Batch
                </>
              )}
            </button>
            {batchProgress && (
              <span className="text-xs text-zinc-300">
                {batchProgress.done}/{batchProgress.total} —{" "}
                <span className="font-mono text-emerald-400">{batchProgress.currentUrl}</span>
              </span>
            )}
          </div>

          <button
            onClick={handleExportCsv}
            disabled={prospects.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "All Sites"],
                ["nextjs", "Next.js Only"],
                ["failing", "Failing CWV / Slow"],
                ["prime", "Grade A Leads"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  filter === key
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : "bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-zinc-500">Sort by worst:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="lcp">Worst LCP</option>
              <option value="inp">Worst INP / TBT</option>
              <option value="ttfb">Highest TTFB</option>
              <option value="recent">Most Recent</option>
            </select>
          </div>
        </div>

        {filteredProspects.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-500">
            No prospects saved yet. Audit a site or paste URLs in the Batch Screener above to start
            building your 50-site database.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-zinc-950/60 text-[10px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Site / Company</th>
                  <th className="px-3 py-3">Stack</th>
                  <th className="px-3 py-3">LCP</th>
                  <th className="px-3 py-3">INP / TBT</th>
                  <th className="px-3 py-3">TTFB</th>
                  <th className="px-3 py-3">Grade / Top Issue</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredProspects.map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-800/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-white">{p.companyName}</div>
                      <div className="font-mono text-[11px] text-zinc-400">{p.origin}</div>
                    </td>
                    <td className="px-3 py-3">
                      {p.isNextJs ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <Zap className="h-3 w-3" />
                          {p.routerType}
                        </span>
                      ) : (
                        <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                          Non-Next
                        </span>
                      )}
                    </td>
                    <td
                      className={`px-3 py-3 font-mono font-semibold ${
                        p.p75LcpMs !== null && p.p75LcpMs > 4000
                          ? "text-rose-400"
                          : p.p75LcpMs !== null && p.p75LcpMs > 2500
                            ? "text-amber-400"
                            : "text-zinc-200"
                      }`}
                    >
                      {fmtMs(p.p75LcpMs)}
                    </td>
                    <td
                      className={`px-3 py-3 font-mono font-semibold ${
                        p.p75InpMs !== null && p.p75InpMs > 500
                          ? "text-rose-400"
                          : p.p75InpMs !== null && p.p75InpMs > 200
                            ? "text-amber-400"
                            : "text-zinc-200"
                      }`}
                    >
                      {fmtMs(p.p75InpMs)}
                    </td>
                    <td
                      className={`px-3 py-3 font-mono ${
                        p.measuredTtfbMs > 800 ? "text-amber-400" : "text-zinc-300"
                      }`}
                    >
                      {fmtMs(p.measuredTtfbMs)}
                    </td>
                    <td className="max-w-[230px] px-3 py-3">
                      <div className="text-[11px] font-semibold text-emerald-300">
                        {p.opportunityGrade}
                      </div>
                      <div className="truncate text-[11px] text-zinc-400" title={p.topBottleneck}>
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
                        className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200"
                      >
                        {OUTREACH_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {p.latestAudit && (
                          <>
                            <button
                              onClick={() => onSelectAudit(p.latestAudit!)}
                              className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                              title="Inspect full audit"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => onOpenTeardown(p.latestAudit!)}
                              className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-emerald-300"
                              title="Open Loom Teardown"
                            >
                              <Video className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => onOpenProposal(p)}
                          className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-sky-300"
                          title="Build ROI Proposal"
                        >
                          <DollarSign className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleReaudit(p)}
                          disabled={reauditingId === p.id}
                          className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-amber-300 disabled:opacity-40"
                          title="Run full PSI + CrUX re-audit"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${reauditingId === p.id ? "animate-spin" : ""}`}
                          />
                        </button>
                        <button
                          onClick={() => onDeleteProspect(p.id)}
                          className="rounded p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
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
      </div>
    </div>
  );
}
