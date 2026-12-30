"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import type { AuditResult } from "@/lib/audit/types";
import { upsertLocalProspectFromAudit } from "@/lib/storage/client-prospects";
import { ThemeToggle } from "@/components/ThemeToggle";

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
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--fg-secondary)] transition-colors hover:text-[var(--fg)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Workbench
          </Link>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] text-[var(--fg-muted)]">
              NextPerf CWV Screener
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        {/* Hero */}
        <section className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--fg-muted)]">
            Next.js Core Web Vitals Diagnostic
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-[var(--fg)] sm:text-4xl">
            Find why your Next.js site fails Core Web Vitals
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--fg-secondary)]">
            Inspect 28-day real-user Chrome UX telemetry, hydration and cache headers, and the top
            three bottlenecks slowing down revenue pages.
          </p>

          <form
            onSubmit={handleScreen}
            className="mx-auto mt-8 flex max-w-xl flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus-within:border-[var(--border-strong)] sm:flex-row"
          >
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://yourstore.com"
              aria-label="Production URL"
              className="h-11 flex-1 bg-transparent px-4 font-mono text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="inline-flex h-11 items-center justify-center gap-2 bg-[var(--accent)] px-5 text-xs font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Scanning
                </>
              ) : (
                <>
                  Run Screener
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </form>

          {error && <p className="mt-3 text-xs text-[var(--bad)]">{error}</p>}
        </section>

        {/* Screener Output */}
        {result && (
          <section className="mt-12 space-y-6">
            <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-6 py-4">
                <div>
                  <div className="text-[11px] text-[var(--fg-muted)]">Screened URL</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-[var(--fg)]">
                    {result.normalizedUrl}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-mono text-[var(--fg-secondary)]">
                    {result.nextjs.isNextJs
                      ? `Next.js · ${result.nextjs.routerType}`
                      : "Web App"}
                  </span>
                  <span className="text-[var(--border-strong)]">|</span>
                  <span className="tabular font-mono font-semibold text-[var(--fg)]">
                    Health {result.healthScore}/100
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] border-b border-[var(--border)] sm:grid-cols-4 sm:divide-y-0">
                <div className="p-4">
                  <div className="text-[11px] text-[var(--fg-muted)]">LCP (≤ 2.50s)</div>
                  <div className="tabular mt-1 font-mono text-xl font-semibold text-[var(--fg)]">
                    {fmtMs(result.field.lcp?.p75 ?? result.lab.lcpMs)}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-[var(--fg-muted)]">INP / TBT (≤ 200ms)</div>
                  <div className="tabular mt-1 font-mono text-xl font-semibold text-[var(--fg)]">
                    {fmtMs(result.field.inp?.p75 ?? result.lab.tbtMs)}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-[var(--fg-muted)]">CLS (≤ 0.10)</div>
                  <div className="tabular mt-1 font-mono text-xl font-semibold text-[var(--fg)]">
                    {result.field.cls?.p75 ?? result.lab.cls ?? "—"}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-[var(--fg-muted)]">Server TTFB</div>
                  <div className="tabular mt-1 font-mono text-xl font-semibold text-[var(--fg)]">
                    {fmtMs(result.field.ttfb?.p75 ?? result.nextjs.measuredTtfbMs)}
                  </div>
                </div>
              </div>

              {/* Top 3 Findings */}
              <div className="p-6">
                <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
                  Top Root Causes
                </h2>

                {result.top3Findings.length === 0 ? (
                  <div className="mt-4 flex items-center gap-2 rounded-md border border-[var(--ok-border)] bg-[var(--ok-bg)] p-4 text-xs text-[var(--ok)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    No major bottlenecks flagged on this landing URL — check product or checkout
                    templates as well.
                  </div>
                ) : (
                  <div className="mt-4 divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">
                    {result.top3Findings.map((f, idx) => (
                      <div key={f.id} className="p-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div className="flex items-baseline gap-2.5">
                            <span className="tabular font-mono text-xs text-[var(--fg-muted)]">
                              0{idx + 1}
                            </span>
                            <span className="text-sm font-medium text-[var(--fg)]">{f.title}</span>
                          </div>
                          <span className="font-mono text-xs text-[var(--ok)]">
                            {f.expectedGain}
                          </span>
                        </div>
                        <p className="mt-1.5 pl-6 text-xs text-[var(--fg-secondary)]">
                          {f.symptom}
                        </p>
                        <p className="mt-2 pl-6 text-xs text-[var(--fg)]">
                          <span className="text-[var(--fg-muted)]">Fix direction: </span>
                          {f.nextJsFix}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer CTA */}
              <div className="flex flex-col items-start justify-between gap-4 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-6 py-4 sm:flex-row sm:items-center">
                <div>
                  <div className="text-sm font-semibold text-[var(--fg)]">
                    Want the fixes shipped as production PRs?
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--fg-secondary)]">
                    Open the full workbench for LCP subpart waterfalls, teardown scripts, and ROI
                    modelling.
                  </p>
                </div>
                <Link
                  href="/"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
                >
                  Open Workbench
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
