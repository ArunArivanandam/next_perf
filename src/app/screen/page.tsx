"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Zap,
} from "lucide-react";
import type { AuditResult } from "@/lib/audit/types";
import { upsertLocalProspectFromAudit } from "@/lib/storage/client-prospects";

function fmtMs(val?: number | null): string {
  if (val === undefined || val === null) return "—";
  return val >= 1000 ? `${(val / 1000).toFixed(2)}s` : `${Math.round(val)}ms`;
}

export default function PublicScreenerPage() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResult | null>(null);

  const handleScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const savedKey =
        typeof window !== "undefined"
          ? localStorage.getItem("nextperf_google_api_key") || undefined
          : undefined;
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          strategy: "mobile",
          psiApiKey: savedKey,
          saveToProspects: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to screen URL.");
      } else {
        const audit = data as AuditResult;
        upsertLocalProspectFromAudit(audit);
        setResult(audit);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Internal Workbench
          </Link>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
            Playbook Week 13–16 Inbound Asset
          </span>
        </div>

        {/* Hero */}
        <div className="text-center">
          <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-xs text-zinc-300">
            <Zap className="h-3.5 w-3.5 text-emerald-400" />
            Free Next.js Core Web Vitals Screener
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Find why your Next.js site fails Core Web Vitals — in 30 seconds
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-zinc-400">
            Enter a production URL. Get your 28-day real-user Chrome UX baseline, Next.js hydration
            &amp; cache diagnostics, and the top 3 likely root causes slowing down revenue pages.
          </p>

          <form
            onSubmit={handleScreen}
            className="mx-auto mt-7 flex max-w-xl flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://yourstore.com"
              className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <Activity className="h-4 w-4" />
                  Screen My Site
                </>
              )}
            </button>
          </form>

          {error && (
            <p className="mt-3 text-xs text-rose-400">{error}</p>
          )}
        </div>

        {/* Screener Output */}
        {result && (
          <div className="mt-10 space-y-6">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                <div>
                  <div className="text-xs text-zinc-400">Screened Property</div>
                  <div className="font-mono text-base font-bold text-white">
                    {result.normalizedUrl}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                    {result.nextjs.isNextJs
                      ? `Next.js (${result.nextjs.routerType})`
                      : "Web App"}
                  </span>
                  <span className="rounded-full border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-semibold text-zinc-200">
                    Health: {result.healthScore}/100
                  </span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                  <div className="text-[11px] text-zinc-400">LCP (target ≤ 2.5s)</div>
                  <div className="mt-1 font-mono text-xl font-bold text-white">
                    {fmtMs(result.field.lcp?.p75 ?? result.lab.lcpMs)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                  <div className="text-[11px] text-zinc-400">INP / TBT (≤ 200ms)</div>
                  <div className="mt-1 font-mono text-xl font-bold text-white">
                    {fmtMs(result.field.inp?.p75 ?? result.lab.tbtMs)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                  <div className="text-[11px] text-zinc-400">CLS (target ≤ 0.10)</div>
                  <div className="mt-1 font-mono text-xl font-bold text-white">
                    {result.field.cls?.p75 ?? result.lab.cls ?? "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                  <div className="text-[11px] text-zinc-400">Server TTFB</div>
                  <div className="mt-1 font-mono text-xl font-bold text-white">
                    {fmtMs(result.field.ttfb?.p75 ?? result.nextjs.measuredTtfbMs)}
                  </div>
                </div>
              </div>

              {/* Top 3 Likely Causes */}
              <div className="mt-6 space-y-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldAlert className="h-4 w-4 text-amber-400" />
                  Top 3 Likely Root Causes
                </h2>
                {result.top3Findings.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                    <CheckCircle2 className="h-4 w-4" />
                    Looking solid on this landing URL — check your checkout or product templates!
                  </div>
                ) : (
                  result.top3Findings.map((f, idx) => (
                    <div
                      key={f.id}
                      className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">
                          {idx + 1}. {f.title}
                        </span>
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          {f.expectedGain}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-400">{f.symptom}</p>
                      <p className="mt-2 text-xs text-zinc-300">
                        <strong className="text-zinc-200">Fix direction:</strong> {f.nextJsFix}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {/* Consulting CTA */}
              <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="text-sm font-bold text-white">
                    Want the fixes shipped as production PRs — not another PDF?
                  </div>
                  <p className="mt-0.5 text-xs text-emerald-200/80">
                    I make Next.js commerce and SaaS sites pass Core Web Vitals and verify the
                    28-day field pass.
                  </p>
                </div>
                <Link
                  href="/"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                >
                  Open Full Proposal
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
