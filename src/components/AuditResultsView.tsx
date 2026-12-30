"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Video,
} from "lucide-react";
import type { AuditResult, Finding, MetricRating } from "@/lib/audit/types";
import { generateTeardownAssets } from "@/lib/audit/teardown";
import {
  BaselineDeltaCard,
  CruxHistoryAndNavPanel,
  DeepDiagnosticsPanel,
  MobileDesktopSplitCard,
  NetworkWaterfallPanel,
  PlaybookChecklistBar,
  TriageAndDiscrepancySection,
} from "./AuditDeepDivePanels";

interface AuditResultsViewProps {
  audit: AuditResult;
  baselineAudit?: AuditResult;
  onSetBaseline?: (audit: AuditResult) => void;
  onSaveToProspects: (audit: AuditResult) => Promise<void>;
  onOpenTeardown: (audit: AuditResult) => void;
  savingProspect?: boolean;
  savedProspect?: boolean;
}

function fmtMs(val?: number | null): string {
  if (val === undefined || val === null) return "—";
  return val >= 1000 ? `${(val / 1000).toFixed(2)}s` : `${Math.round(val)}ms`;
}

function ratingMeta(rating?: MetricRating): {
  dot: string;
  text: string;
  label: string;
} {
  switch (rating) {
    case "good":
      return {
        dot: "bg-ok",
        text: "text-ok",
        label: "Pass",
      };
    case "needs-improvement":
      return {
        dot: "bg-warn",
        text: "text-warn",
        label: "Needs work",
      };
    case "poor":
      return {
        dot: "bg-bad",
        text: "text-bad",
        label: "Poor",
      };
    default:
      return {
        dot: "bg-line-strong",
        text: "text-ink-muted",
        label: "No field",
      };
  }
}

function severityDot(sev: Finding["severity"]): string {
  if (sev === "critical") return "bg-bad";
  if (sev === "high") return "bg-warn";
  return "bg-info";
}

export function AuditResultsView({
  audit,
  baselineAudit,
  onSetBaseline,
  onSaveToProspects,
  onOpenTeardown,
  savingProspect,
  savedProspect,
}: AuditResultsViewProps) {
  const [expandedFinding, setExpandedFinding] = useState<string | null>(
    audit.top3Findings[0]?.id ?? null,
  );
  const [copiedReport, setCopiedReport] = useState(false);
  const [lcpSubpartMode, setLcpSubpartMode] = useState<"field" | "lab">("field");

  const hasBothLcpSubparts =
    Boolean(audit.field.fieldLcpSubparts) && Boolean(audit.lab.lcpSubparts?.available);
  const activeLcpSubparts =
    hasBothLcpSubparts && lcpSubpartMode === "lab" && audit.lab.lcpSubparts
      ? audit.lab.lcpSubparts
      : audit.lcpSubparts;

  const handleCopyMarkdown = () => {
    const assets = generateTeardownAssets(audit);
    navigator.clipboard.writeText(assets.fullReportMarkdown);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const routerLabel =
    audit.nextjs.routerType === "app-router"
      ? "Next.js App Router"
      : audit.nextjs.routerType === "pages-router"
        ? "Next.js Pages Router"
        : audit.nextjs.routerType === "hybrid"
          ? "Next.js Hybrid"
          : audit.nextjs.isNextJs
            ? "Next.js"
            : "Non-Next.js";

  const subTotal = Math.max(
    1,
    activeLcpSubparts.ttfbMs +
      activeLcpSubparts.resourceLoadDelayMs +
      activeLcpSubparts.resourceLoadDurationMs +
      activeLcpSubparts.elementRenderDelayMs,
  );

  const subpartSegments = [
    {
      key: "ttfb" as const,
      label: "TTFB",
      ms: activeLcpSubparts.ttfbMs,
      pct: Math.round((activeLcpSubparts.ttfbMs / subTotal) * 100),
      barColor: "bg-zinc-700 dark:bg-zinc-300",
      dotColor: "bg-zinc-700 dark:bg-zinc-300",
      hint: "Server compute, DB waterfalls, or cache bypass",
    },
    {
      key: "resource-load-delay" as const,
      label: "Resource Load Delay",
      ms: activeLcpSubparts.resourceLoadDelayMs,
      pct: Math.round((activeLcpSubparts.resourceLoadDelayMs / subTotal) * 100),
      barColor: "bg-amber-500",
      dotColor: "bg-amber-500",
      hint: "Late discovery via lazy-loading, CSS bg, or client render",
    },
    {
      key: "resource-load-duration" as const,
      label: "Resource Load Duration",
      ms: activeLcpSubparts.resourceLoadDurationMs,
      pct: Math.round((activeLcpSubparts.resourceLoadDurationMs / subTotal) * 100),
      barColor: "bg-blue-600 dark:bg-blue-400",
      dotColor: "bg-blue-600 dark:bg-blue-400",
      hint: "Oversized asset bytes, missing AVIF/WebP, or edge miss",
    },
    {
      key: "element-render-delay" as const,
      label: "Element Render Delay",
      ms: activeLcpSubparts.elementRenderDelayMs,
      pct: Math.round((activeLcpSubparts.elementRenderDelayMs / subTotal) * 100),
      barColor: "bg-rose-600 dark:bg-rose-400",
      dotColor: "bg-rose-600 dark:bg-rose-400",
      hint: "Render-blocking head CSS/JS, webfonts, or hydration lock",
    },
  ];

  const cwvCards = [
    {
      name: "LCP",
      full: "Largest Contentful Paint",
      target: "≤ 2.50s",
      fieldVal: fmtMs(audit.field.lcp?.p75),
      fieldRating: audit.field.lcp?.rating,
      dist: audit.field.lcp?.distribution,
      labLabel: "Lab LCP",
      labVal: fmtMs(audit.lab.lcpMs),
    },
    {
      name: "INP",
      full: "Interaction to Next Paint",
      target: "≤ 200ms",
      fieldVal: fmtMs(audit.field.inp?.p75),
      fieldRating: audit.field.inp?.rating,
      dist: audit.field.inp?.distribution,
      labLabel: "Lab TBT",
      labVal: fmtMs(audit.lab.tbtMs),
    },
    {
      name: "CLS",
      full: "Cumulative Layout Shift",
      target: "≤ 0.10",
      fieldVal: audit.field.cls ? String(audit.field.cls.p75) : "—",
      fieldRating: audit.field.cls?.rating,
      dist: audit.field.cls?.distribution,
      labLabel: "Lab CLS",
      labVal: audit.lab.cls !== undefined ? String(audit.lab.cls) : "—",
    },
    {
      name: "TTFB",
      full: "Time to First Byte",
      target: "≤ 800ms",
      fieldVal: fmtMs(audit.field.ttfb?.p75),
      fieldRating: audit.field.ttfb?.rating,
      dist: audit.field.ttfb?.distribution,
      labLabel: "Live TTFB",
      labVal: fmtMs(audit.lab.ttfbMs ?? audit.nextjs.measuredTtfbMs),
    },
  ];

  const healthColor =
    audit.healthScore >= 80
      ? "text-ok"
      : audit.healthScore >= 55
        ? "text-warn"
        : "text-bad";

  return (
    <div className="space-y-6">
      {/* Executive Summary Band */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-lg font-semibold tracking-tight text-ink">
                {audit.normalizedUrl}
              </h2>
              <a
                href={audit.normalizedUrl}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-ink-muted transition-colors hover:text-ink"
                title="Open URL in new tab"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
              <span className="font-medium text-ink">{routerLabel}</span>
              <span className="text-line-strong">·</span>
              <span>{audit.nextjs.hostingPlatform}</span>
              <span className="text-line-strong">·</span>
              <span className="uppercase">{audit.strategy}</span>
              <span className="text-line-strong">·</span>
              <span className="font-mono">HTTP {audit.nextjs.statusCode}</span>
              {audit.nextjs.redirectCount > 0 && (
                <>
                  <span className="text-line-strong">·</span>
                  <span>{audit.nextjs.redirectCount} redirect(s)</span>
                </>
              )}
              {audit.lab.performanceScore !== undefined && (
                <>
                  <span className="text-line-strong">·</span>
                  <span className="tabular-nums">
                    Lighthouse{" "}
                    <strong className="font-mono font-semibold text-ink">
                      {audit.lab.performanceScore}/100
                    </strong>
                  </span>
                </>
              )}
              <span className="text-line-strong">·</span>
              <span className="font-mono text-ink">Lead {audit.opportunityGrade}</span>
            </div>

            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-muted">
              <span>Audited {new Date(audit.auditedAt).toLocaleString()}</span>
              <span>·</span>
              <span>
                Field:{" "}
                <span className="font-mono text-ink-secondary">{audit.field.source}</span>
              </span>
              {(audit.field.source === "crux-origin" || audit.field.source === "psi-origin") && (
                <span className="rounded-sm border border-warn-border bg-warn-bg px-1.5 py-0.5 font-mono text-[10px] text-warn">
                  Origin fallback
                </span>
              )}
              {(audit.field.source === "crux-url" || audit.field.source === "psi-url") && (
                <span className="rounded-sm border border-ok-border bg-ok-bg px-1.5 py-0.5 font-mono text-[10px] text-ok">
                  URL-level
                </span>
              )}
              {audit.field.collectionPeriod && (
                <>
                  <span>·</span>
                  <span className="font-mono">
                    28d window: {audit.field.collectionPeriod.firstDate} →{" "}
                    {audit.field.collectionPeriod.lastDate}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center divide-x divide-line rounded-md border border-line bg-surface-subtle">
              <div className="px-3.5 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  Health
                </div>
                <div className={`font-mono text-xl leading-tight font-semibold tabular-nums ${healthColor}`}>
                  {audit.healthScore}
                </div>
              </div>
              <div className="px-3.5 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  CWV Field
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium">
                  {audit.field.overallPass === true ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                      <span className="text-ok">Pass</span>
                    </>
                  ) : audit.field.overallPass === false ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-bad" />
                      <span className="text-bad">Failing</span>
                    </>
                  ) : (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
                      <span className="text-ink-muted">No CrUX</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-subtle px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSaveToProspects(audit)}
              disabled={savingProspect}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors hover:border-line-strong disabled:opacity-50"
            >
              {savedProspect ? (
                <>
                  <Check className="h-3.5 w-3.5 text-ok" />
                  Saved
                </>
              ) : (
                <>
                  <Bookmark className="h-3.5 w-3.5 text-ink-secondary" />
                  Save Prospect
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onOpenTeardown(audit)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors hover:border-line-strong"
            >
              <Video className="h-3.5 w-3.5 text-ink-secondary" />
              Teardown Script
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
          >
            {copiedReport ? (
              <Check className="h-3.5 w-3.5 text-ok" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedReport ? "Copied .md" : "Copy Report"}
          </button>
        </div>

        {audit.apiStatus.warnings.length > 0 && (
          <div className="border-t border-warn-border bg-warn-bg px-5 py-3 text-xs text-warn">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="space-y-1">
                {audit.apiStatus.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Before / After 28-Day Re-Measurement Delta */}
      {baselineAudit && (
        <BaselineDeltaCard
          baseline={baselineAudit}
          current={audit}
          onSetBaseline={onSetBaseline}
        />
      )}

      {/* 7-Stage Playbook Audit Checklist */}
      <PlaybookChecklistBar audit={audit} />

      {/* Frontend vs. Backend Triage & Field vs. Lab Discrepancies */}
      <TriageAndDiscrepancySection audit={audit} />

      {/* Unified 4-Column CWV Strip */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="grid divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
          {cwvCards.map((c) => {
            const st = ratingMeta(c.fieldRating);
            return (
              <div key={c.name} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-xs font-semibold tracking-tight text-ink">
                        {c.name}
                      </span>
                      <span className="font-mono text-[11px] text-ink-muted">{c.target}</span>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${st.text}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                      {st.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{c.full}</p>

                  <div className="mt-4 flex items-baseline justify-between gap-3">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                        Field p75
                      </div>
                      <div className={`mt-0.5 font-mono text-2xl font-semibold tracking-tight tabular-nums ${st.text}`}>
                        {c.fieldVal}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                        {c.labLabel}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-medium tabular-nums text-ink">
                        {c.labVal}
                      </div>
                    </div>
                  </div>
                </div>

                {c.dist ? (
                  <div className="mt-4 space-y-1.5">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className="bg-emerald-600 dark:bg-emerald-400"
                        style={{ width: `${c.dist.good}%` }}
                        title={`Good: ${c.dist.good}%`}
                      />
                      <div
                        className="bg-amber-500"
                        style={{ width: `${c.dist.needsImprovement}%` }}
                        title={`Needs improvement: ${c.dist.needsImprovement}%`}
                      />
                      <div
                        className="bg-rose-600 dark:bg-rose-400"
                        style={{ width: `${c.dist.poor}%` }}
                        title={`Poor: ${c.dist.poor}%`}
                      />
                    </div>
                    <div className="flex justify-between font-mono text-[10px] tabular-nums text-ink-muted">
                      <span>{c.dist.good}% good</span>
                      <span>{c.dist.poor}% poor</span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 text-[11px] text-ink-muted">
                    {audit.field.available
                      ? "Not reported in CrUX"
                      : "Add Google API key for CrUX"}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Secondary Telemetry Strip (FCP, Speed Index, RTT/bfcache, Page Weight, Main Thread) */}
        <div className="grid grid-cols-2 divide-x divide-y divide-line border-t border-line bg-surface-subtle text-xs sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
          <div className="px-4 py-3">
            <div className="text-[10px] uppercase tracking-wider text-ink-muted">FCP (≤ 1.80s)</div>
            <div className="mt-0.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-sm font-semibold text-ink">
                {fmtMs(audit.field.fcp?.p75 ?? audit.lab.fcpMs)}
              </span>
              {audit.field.fcp && audit.lab.fcpMs !== undefined && (
                <span className="text-[10px] text-ink-muted">Lab {fmtMs(audit.lab.fcpMs)}</span>
              )}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[10px] uppercase tracking-wider text-ink-muted">Speed Index</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink">
              {fmtMs(audit.lab.siMs)}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[10px] uppercase tracking-wider text-ink-muted">
              {audit.field.rtt ? "Field RTT / bfcache" : "Main-Thread / Bootup"}
            </div>
            <div className="mt-0.5 flex items-baseline gap-2 font-mono tabular-nums">
              {audit.field.rtt ? (
                <>
                  <span className="text-sm font-semibold text-ink">
                    {fmtMs(audit.field.rtt.p75)}
                  </span>
                  {audit.field.navigationTypes && (
                    <span className="text-[10px] text-ink-muted">
                      bfcache {audit.field.navigationTypes.backForwardCache}%
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="text-sm font-semibold text-ink">
                    {fmtMs(audit.lab.mainThreadWorkMs)}
                  </span>
                  {audit.lab.bootupTimeMs !== undefined && (
                    <span className="text-[10px] text-ink-muted">
                      JS {fmtMs(audit.lab.bootupTimeMs)}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[10px] uppercase tracking-wider text-ink-muted">Total Page Weight</div>
            <div className="mt-0.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-sm font-semibold text-ink">
                {audit.lab.totalByteWeightKb !== undefined
                  ? audit.lab.totalByteWeightKb >= 1024
                    ? `${(audit.lab.totalByteWeightKb / 1024).toFixed(2)} MB`
                    : `${audit.lab.totalByteWeightKb} KB`
                  : "—"}
              </span>
              {audit.lab.unusedCssKb !== undefined && audit.lab.unusedCssKb > 0 && (
                <span className="text-[10px] text-ink-muted">
                  {audit.lab.unusedCssKb} KB unused CSS
                </span>
              )}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[10px] uppercase tracking-wider text-ink-muted">
              Long Tasks / DOM
            </div>
            <div className="mt-0.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span
                className={`text-sm font-semibold ${
                  (audit.lab.longTasks?.length ?? 0) >= 3 ? "text-warn" : "text-ink"
                }`}
              >
                {audit.lab.available ? `${audit.lab.longTasks.length} tasks` : "—"}
              </span>
              {audit.lab.domNodes !== undefined && (
                <span className="text-[10px] text-ink-muted">
                  {audit.lab.domNodes.toLocaleString()} nodes
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Mobile vs. Desktop CrUX Comparison */}
      <MobileDesktopSplitCard audit={audit} />

      {/* CrUX Rolling History & Navigation Context */}
      <CruxHistoryAndNavPanel audit={audit} />

      {/* LCP 4-Subpart Attribution */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-ink">
              LCP 4-Phase Attribution
              <span className="ml-2 font-mono text-xs font-normal tabular-nums text-ink-secondary">
                {fmtMs(activeLcpSubparts.totalMs)} total
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Isolates which request or rendering stage owns the LCP budget · source:{" "}
              <span
                className={`font-mono ${
                  activeLcpSubparts.source === "crux-field" ? "font-semibold text-ok" : "text-ink"
                }`}
              >
                {activeLcpSubparts.source === "crux-field"
                  ? "CrUX real-user field"
                  : activeLcpSubparts.source}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasBothLcpSubparts && (
              <div className="inline-flex rounded-md bg-surface-subtle p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setLcpSubpartMode("field")}
                  className={`rounded-sm px-2 py-0.5 font-medium transition-colors ${
                    lcpSubpartMode === "field"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  CrUX Field
                </button>
                <button
                  type="button"
                  onClick={() => setLcpSubpartMode("lab")}
                  className={`rounded-sm px-2 py-0.5 font-medium transition-colors ${
                    lcpSubpartMode === "lab"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  Lighthouse Lab
                </button>
              </div>
            )}
            <span className="rounded-sm border border-line bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink">
              Dominant:{" "}
              {subpartSegments.find((s) => s.key === activeLcpSubparts.dominantPart)?.label}
            </span>
          </div>
        </div>

        <div className="p-5">
          {/* Waterfall Bar */}
          <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-xs bg-surface-subtle">
            {subpartSegments.map((seg) => (
              <div
                key={seg.key}
                className={`${seg.barColor} transition-all`}
                style={{ width: `${Math.max(seg.pct, 3)}%` }}
                title={`${seg.label}: ${fmtMs(seg.ms)} (${seg.pct}%)`}
              />
            ))}
          </div>

          <div className="mt-4 grid divide-y divide-line rounded-md border border-line sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
            {subpartSegments.map((seg) => {
              const isDom = seg.key === activeLcpSubparts.dominantPart;
              return (
                <div
                  key={seg.key}
                  className={`p-3.5 ${isDom ? "bg-surface-subtle" : "bg-surface"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-ink">
                      <span className={`h-2 w-2 rounded-xs ${seg.dotColor}`} />
                      {seg.label}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                      {fmtMs(seg.ms)}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] tabular-nums text-ink-muted">
                    {seg.pct}% of LCP {isDom ? "· primary bottleneck" : ""}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-ink-secondary">
                    {seg.hint}
                  </p>
                </div>
              );
            })}
          </div>

          {(audit.lcpSubparts.lcpElementSnippet || audit.lcpSubparts.lcpResourceUrl) && (
            <div className="mt-4 space-y-2 rounded-md border border-line bg-code-bg px-3.5 py-2.5 text-xs">
              {audit.lcpSubparts.lcpElementSnippet && (
                <div className="flex items-baseline gap-2">
                  <span className="shrink-0 font-medium text-ink-secondary">LCP Element</span>
                  <code className="break-all text-code-fg">
                    {audit.lcpSubparts.lcpElementSnippet}
                  </code>
                </div>
              )}
              {audit.lcpSubparts.lcpResourceUrl && (
                <div className="flex items-baseline gap-2">
                  <span className="shrink-0 font-medium text-ink-secondary">LCP Asset</span>
                  <a
                    href={audit.lcpSubparts.lcpResourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all font-mono text-[11px] text-info hover:underline"
                  >
                    {audit.lcpSubparts.lcpResourceUrl}
                  </a>
                </div>
              )}
            </div>
          )}

          {audit.nextjs.images.heroCandidates.length > 0 && (
            <div className="mt-4 overflow-hidden rounded-md border border-line">
              <div className="flex items-center justify-between border-b border-line bg-surface-subtle px-3.5 py-2 text-[11px]">
                <span className="font-medium text-ink">
                  Above-the-Fold Hero &lt;img&gt; Candidates (First{" "}
                  {audit.nextjs.images.heroCandidates.length})
                </span>
                <span className="font-mono text-ink-muted">
                  preload: {audit.nextjs.images.hasImagePreload ? "yes" : "no"} · fetchpriority=high:{" "}
                  {audit.nextjs.images.hasFetchPriorityHigh ? "yes" : "no"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-line bg-surface text-[10px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Image Source</th>
                      <th className="px-3 py-1.5 font-medium">next/image</th>
                      <th className="px-3 py-1.5 font-medium">loading</th>
                      <th className="px-3 py-1.5 font-medium">priority</th>
                      <th className="px-3 py-1.5 font-medium">sized</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {audit.nextjs.images.heroCandidates.map((img, idx) => (
                      <tr key={idx}>
                        <td className="max-w-xs truncate px-3 py-1.5 font-mono text-ink" title={img.src}>
                          {img.src || "(inline / empty)"}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-ink-secondary">
                          {img.usesNextImage ? "yes" : "no"}
                        </td>
                        <td
                          className={`px-3 py-1.5 font-mono ${
                            img.loading === "lazy" ? "font-semibold text-bad" : "text-ink-secondary"
                          }`}
                        >
                          {img.loading || "eager"}
                        </td>
                        <td
                          className={`px-3 py-1.5 font-mono ${
                            img.fetchPriority === "high" ? "font-semibold text-ok" : "text-ink-muted"
                          }`}
                        >
                          {img.fetchPriority || "auto"}
                        </td>
                        <td
                          className={`px-3 py-1.5 font-mono ${
                            img.hasDimensions ? "text-ok" : "text-warn"
                          }`}
                        >
                          {img.hasDimensions ? "yes" : "missing"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Visual Network Waterfall */}
      <NetworkWaterfallPanel key={`wf-${audit.id}`} audit={audit} />

      {/* INP, Main-Thread, Post-Hydration 3P, CLS & Coverage Deep Dive */}
      <DeepDiagnosticsPanel key={audit.id} audit={audit} />

      {/* Ranked Root Causes (ICE Ledger) */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-ink">
              Ranked Root Causes
              <span className="ml-2 font-mono text-xs font-normal tabular-nums text-ink-muted">
                {audit.findings.length}
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Ordered by ICE priority{" "}
              <code className="text-ink">(Impact × Confidence) ÷ Effort</code>. Top three define the
              immediate PR scope.
            </p>
          </div>
        </div>

        {audit.findings.length === 0 ? (
          <div className="p-6 text-xs text-ink-secondary">
            No major bottlenecks detected on this URL. Check revenue templates (product, collection,
            checkout) or add a Google PSI/CrUX API key for deeper field validation.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {audit.findings.map((finding, idx) => {
              const isOpen = expandedFinding === finding.id;
              const isTop3 = idx < 3;
              return (
                <div key={finding.id}>
                  <button
                    type="button"
                    onClick={() => setExpandedFinding(isOpen ? null : finding.id)}
                    className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-hover"
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span
                        className={`mt-0.5 shrink-0 font-mono text-xs font-semibold tabular-nums ${
                          isTop3 ? "text-ink" : "text-ink-muted"
                        }`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-medium uppercase tracking-wider text-ink-secondary">
                            <span className={`h-1.5 w-1.5 rounded-full ${severityDot(finding.severity)}`} />
                            {finding.severity}
                          </span>
                          <span className="text-line-strong">·</span>
                          <span className="text-ink-secondary">{finding.category}</span>
                          <span className="text-line-strong">·</span>
                          <span className="font-mono text-ok">{finding.expectedGain}</span>
                          {isTop3 && (
                            <span className="rounded-sm bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink">
                              PR Scope
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-medium text-ink">{finding.title}</h4>
                        <p className="text-xs text-ink-secondary">{finding.symptom}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4">
                      <div className="text-right">
                        <div className="font-mono text-base font-semibold tabular-nums text-ink">
                          {finding.priorityScore}
                        </div>
                        <div className="font-mono text-[10px] tabular-nums text-ink-muted">
                          I:{finding.impact} C:{finding.confidence} E:{finding.effort}
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-ink-muted" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-ink-muted" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="space-y-4 border-t border-line bg-surface-subtle px-5 py-4 text-xs sm:pl-12">
                      <div className="grid gap-5 md:grid-cols-2">
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                            Observed Evidence
                          </div>
                          <ul className="list-disc space-y-1 pl-4 text-ink">
                            {finding.evidence.map((ev, i) => (
                              <li key={i}>{ev}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="space-y-3">
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                              Root Cause
                            </div>
                            <p className="mt-1 leading-relaxed text-ink-secondary">
                              {finding.rootCause}
                            </p>
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                              Recommended Fix · {finding.estimatedHours}
                            </div>
                            <p className="mt-1 leading-relaxed text-ink">{finding.nextJsFix}</p>
                          </div>
                        </div>
                      </div>

                      {finding.codeHint && (
                        <div className="overflow-hidden rounded-md border border-line bg-code-bg">
                          <div className="border-b border-line px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                            Implementation Pattern
                          </div>
                          <pre className="overflow-x-auto p-3 text-xs leading-relaxed text-code-fg">
                            <code>{finding.codeHint}</code>
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Next.js Runtime & Third-Party Grid */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Caching & Payloads */}
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="border-b border-line px-5 py-3.5">
            <h3 className="text-sm font-semibold tracking-tight text-ink">
              Caching, Hydration &amp; Payloads
            </h3>
          </div>

          <div className="grid grid-cols-2 divide-x divide-y divide-line text-xs">
            <div className="p-4">
              <div className="text-[11px] text-ink-muted">HTML Document</div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums text-ink">
                {audit.nextjs.htmlSizeKb} KB
              </div>
              <div className="mt-0.5 text-[11px] text-ink-secondary">
                {audit.nextjs.contentEncoding ?? "uncompressed"}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-ink-muted">
                {audit.nextjs.payloads.nextDataKb > 0
                  ? "__NEXT_DATA__ Payload"
                  : "RSC __next_f Stream"}
              </div>
              <div
                className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                  Math.max(audit.nextjs.payloads.nextDataKb, audit.nextjs.payloads.rscFlightKb) >
                  128
                    ? "text-bad"
                    : "text-ink"
                }`}
              >
                {audit.nextjs.payloads.nextDataKb > 0
                  ? `${audit.nextjs.payloads.nextDataKb} KB`
                  : `${audit.nextjs.payloads.rscFlightKb} KB`}
              </div>
              <div className="mt-0.5 text-[11px] text-ink-secondary">
                {audit.nextjs.payloads.rscChunkCount > 0
                  ? `${audit.nextjs.payloads.rscChunkCount} chunks${
                      audit.nextjs.payloads.rscToHtmlRatio
                        ? ` · ${audit.nextjs.payloads.rscToHtmlRatio}% of HTML`
                        : ""
                    }`
                  : "Warning threshold >128 KB"}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-ink-muted">/_next/static JS</div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums text-ink">
                {audit.lab.totalJsKb !== undefined
                  ? `${audit.lab.totalJsKb} KB`
                  : `${audit.nextjs.payloads.sampledNextJsChunksKb} KB`}
              </div>
              <div className="mt-0.5 text-[11px] text-ink-secondary">
                {audit.lab.unusedJsKb !== undefined
                  ? `${audit.lab.unusedJsKb} KB unused (Lab)`
                  : `${audit.nextjs.payloads.nextJsChunkCount} chunks linked`}
              </div>
            </div>

            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-ink-muted">Cache Status</span>
                {audit.nextjs.cacheHeaders.hasSetCookie && (
                  <span className="rounded-sm border border-warn-border bg-warn-bg px-1.5 py-0.5 font-mono text-[10px] text-warn">
                    Set-Cookie
                  </span>
                )}
              </div>
              <div
                className={`mt-1 font-mono text-base font-semibold ${
                  audit.nextjs.cacheHeaders.isCacheHit
                    ? "text-ok"
                    : audit.nextjs.cacheHeaders.isDynamicBypass
                      ? "text-warn"
                      : "text-ink"
                }`}
              >
                {audit.nextjs.cacheHeaders.xVercelCache ||
                  audit.nextjs.cacheHeaders.xNextjsCache ||
                  (audit.nextjs.cacheHeaders.isDynamicBypass ? "BYPASS" : "UNSET")}
              </div>
              <div
                className="mt-0.5 truncate font-mono text-[11px] text-ink-secondary"
                title={audit.nextjs.cacheHeaders.cacheControl ?? ""}
              >
                {audit.nextjs.cacheHeaders.cacheControl ?? "No Cache-Control header"}
              </div>
              {audit.nextjs.cacheHeaders.xNextjsStaleTime && (
                <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                  stale-time: {audit.nextjs.cacheHeaders.xNextjsStaleTime}s
                </div>
              )}
            </div>
          </div>

          {audit.nextjs.renderingSignals && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-subtle px-4 py-2.5 text-[11px]">
              <span className="font-mono text-ink-secondary">
                {audit.nextjs.renderingSignals.nextJsVersionHint || routerLabel}
              </span>
              <div className="flex items-center gap-3 font-mono text-ink-secondary">
                <span>
                  Suspense streaming:{" "}
                  <strong className="text-ink">
                    {audit.nextjs.renderingSignals.hasSuspenseStreaming
                      ? `Yes (${audit.nextjs.renderingSignals.suspenseBoundaryCount})`
                      : "No"}
                  </strong>
                </span>
                <span>
                  PPR:{" "}
                  <strong
                    className={
                      audit.nextjs.renderingSignals.hasPprSignals ? "text-ok" : "text-ink-muted"
                    }
                  >
                    {audit.nextjs.renderingSignals.hasPprSignals ? "Detected" : "No"}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {audit.nextjs.detectedSignals.length > 0 && (
            <div className="border-t border-line p-4">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Framework Signals
              </div>
              <div className="flex flex-wrap gap-1.5">
                {audit.nextjs.detectedSignals.map((sig, i) => (
                  <span
                    key={i}
                    className="rounded-sm border border-line bg-surface-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
                  >
                    {sig}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Third-Party Scripts, Images & Fonts */}
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h3 className="text-sm font-semibold tracking-tight text-ink">
              Third-Party Scripts, Images &amp; Fonts
            </h3>
            <span className="font-mono text-[11px] tabular-nums text-ink-muted">
              {audit.nextjs.scripts.thirdPartyCount} 3P · {audit.nextjs.scripts.renderBlockingHead}{" "}
              blocking
            </span>
          </div>

          <div className="space-y-4 p-4">
            {audit.nextjs.scripts.thirdParties.length > 0 ? (
              <div className="max-h-44 overflow-y-auto rounded-md border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line bg-surface-subtle text-[10px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Vendor</th>
                      <th className="px-3 py-2 font-medium">Category</th>
                      <th className="px-3 py-2 font-medium">INP Risk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {audit.nextjs.scripts.thirdParties.map((tp, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-1.5 font-medium text-ink">{tp.name}</td>
                        <td className="px-3 py-1.5 text-ink-secondary">{tp.category}</td>
                        <td className="px-3 py-1.5">
                          <span
                            className={`font-mono text-[11px] uppercase ${
                              tp.inpRisk === "high"
                                ? "text-bad"
                                : tp.inpRisk === "medium"
                                  ? "text-warn"
                                  : "text-ink-muted"
                            }`}
                          >
                            {tp.inpRisk}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5 text-xs text-ink-secondary">
                No heavy third-party tags detected in initial HTML. Check DevTools Network for tags
                injected post-hydration.
              </div>
            )}

            <div className="grid grid-cols-2 divide-x divide-line rounded-md border border-line text-xs">
              <div className="space-y-1.5 p-3.5">
                <div className="font-medium text-ink">
                  Images{" "}
                  <span className="font-mono tabular-nums text-ink-muted">
                    ({audit.nextjs.images.totalImages})
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-ink-secondary">
                  <span>next/image</span>
                  <span className="font-mono font-medium tabular-nums text-ink">
                    {audit.nextjs.images.usesNextImageCount}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-ink-secondary">
                  <span>Lazy hero</span>
                  <span
                    className={`font-mono font-medium tabular-nums ${
                      audit.nextjs.images.lazyLoadedHeroCandidates > 0 ? "text-bad" : "text-ok"
                    }`}
                  >
                    {audit.nextjs.images.lazyLoadedHeroCandidates}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-ink-secondary">
                  <span>No dimensions</span>
                  <span
                    className={`font-mono font-medium tabular-nums ${
                      audit.nextjs.images.missingDimensionsCount > 0 ? "text-warn" : "text-ok"
                    }`}
                  >
                    {audit.nextjs.images.missingDimensionsCount}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 p-3.5">
                <div className="font-medium text-ink">Fonts &amp; Head</div>
                <div className="flex justify-between text-[11px] text-ink-secondary">
                  <span>next/font</span>
                  <span
                    className={`font-mono font-medium ${
                      audit.nextjs.fonts.usesNextFont ? "text-ok" : "text-warn"
                    }`}
                  >
                    {audit.nextjs.fonts.usesNextFont ? "Yes" : "No"}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-ink-secondary">
                  <span>Ext. Google Fonts</span>
                  <span
                    className={`font-mono font-medium tabular-nums ${
                      audit.nextjs.fonts.externalGoogleFontsLinks > 0 ? "text-bad" : "text-ok"
                    }`}
                  >
                    {audit.nextjs.fonts.externalGoogleFontsLinks}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-ink-secondary">
                  <span>Blocking head</span>
                  <span className="font-mono font-medium tabular-nums text-ink">
                    {audit.nextjs.stylesheets.renderBlockingHead} CSS /{" "}
                    {audit.nextjs.scripts.renderBlockingHead} JS
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Metadata Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-[11px] text-ink-muted">
        <span>
          CrUX field values reflect a 28-day rolling window of real Chrome traffic; lab values
          reflect a single synthetic run.
        </span>
        <span className="font-mono">
          {audit.origin} · PSI: {audit.apiStatus.psiStatus} · CrUX: {audit.apiStatus.cruxStatus}
        </span>
      </footer>
    </div>
  );
}
