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
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Workbench
          </Link>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] text-ink-muted">NextPerf CWV Screener</span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        {/* Hero */}
        <section className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-[11px] uppercase tracking-widest text-ink-muted">
            Next.js Core Web Vitals Diagnostic
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Find why your Next.js site fails Core Web Vitals
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
            Inspect 28-day real-user Chrome UX telemetry, hydration and cache headers, and the top
            three bottlenecks slowing down revenue pages.
          </p>

          <form
            onSubmit={handleScreen}
            className="mx-auto mt-8 flex max-w-xl flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-2xs focus-within:border-line-strong sm:flex-row"
          >
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://yourstore.com"
              aria-label="Production URL"
              className="h-11 flex-1 bg-transparent px-4 font-mono text-sm text-ink placeholder:text-ink-muted focus:outline-hidden"
            />
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="inline-flex h-11 items-center justify-center gap-2 bg-accent px-5 text-xs font-medium text-accent-fg transition-colors hover:bg-accent-hover disabled:opacity-40"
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

          {error && <p className="mt-3 text-xs text-bad">{error}</p>}
        </section>

        {/* Screener Output */}
        {result && (
          <section className="mt-12 space-y-6">
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
                <div>
                  <div className="text-[11px] text-ink-muted">Screened URL</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                    {result.normalizedUrl}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-mono text-ink-secondary">
                    {result.nextjs.isNextJs
                      ? `Next.js · ${result.nextjs.routerType}`
                      : "Web App"}
                  </span>
                  <span className="text-line-strong">|</span>
                  <span className="font-mono font-semibold tabular-nums text-ink">
                    Health {result.healthScore}/100
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-y divide-line border-b border-line sm:grid-cols-4 sm:divide-y-0">
                <div className="p-4">
                  <div className="text-[11px] text-ink-muted">LCP (≤ 2.50s)</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
                    {fmtMs(result.field.lcp?.p75 ?? result.lab.lcpMs)}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-ink-muted">INP / TBT (≤ 200ms)</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
                    {fmtMs(result.field.inp?.p75 ?? result.lab.tbtMs)}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-ink-muted">CLS (≤ 0.10)</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
                    {result.field.cls?.p75 ?? result.lab.cls ?? "—"}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-ink-muted">Server TTFB</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
                    {fmtMs(result.field.ttfb?.p75 ?? result.nextjs.measuredTtfbMs)}
                  </div>
                </div>
              </div>

              {/* Top 3 Findings */}
              <div className="p-6">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Top Root Causes
                </h2>

                {result.top3Findings.length === 0 ? (
                  <div className="mt-4 flex items-center gap-2 rounded-md border border-ok-border bg-ok-bg p-4 text-xs text-ok">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    No major bottlenecks flagged on this landing URL — check product or checkout
                    templates as well.
                  </div>
                ) : (
                  <div className="mt-4 divide-y divide-line rounded-md border border-line">
                    {result.top3Findings.map((f, idx) => (
                      <div key={f.id} className="p-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div className="flex items-baseline gap-2.5">
                            <span className="font-mono text-xs tabular-nums text-ink-muted">
                              0{idx + 1}
                            </span>
                            <span className="text-sm font-medium text-ink">{f.title}</span>
                          </div>
                          <span className="font-mono text-xs text-ok">{f.expectedGain}</span>
                        </div>
                        <p className="mt-1.5 pl-6 text-xs text-ink-secondary">{f.symptom}</p>
                        <p className="mt-2 pl-6 text-xs text-ink">
                          <span className="text-ink-muted">Fix direction: </span>
                          {f.nextJsFix}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer CTA */}
              <div className="flex flex-col items-start justify-between gap-4 border-t border-line bg-surface-subtle px-6 py-4 sm:flex-row sm:items-center">
                <div>
                  <div className="text-sm font-semibold text-ink">
                    Want the fixes shipped as production PRs?
                  </div>
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    Open the full workbench for LCP subpart waterfalls, teardown scripts, and ROI
                    modelling.
                  </p>
                </div>
                <Link
                  href="/"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-accent px-4 text-xs font-medium text-accent-fg transition-colors hover:bg-accent-hover"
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
