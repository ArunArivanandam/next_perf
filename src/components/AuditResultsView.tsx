"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
  DollarSign,
  ExternalLink,
  FileText,
  Gauge,
  Globe,
  Image as ImageIcon,
  Layers,
  Server,
  ShieldAlert,
  Sparkles,
  Type,
  Video,
  Zap,
} from "lucide-react";
import type { AuditResult, Finding, MetricRating } from "@/lib/audit/types";
import { generateTeardownAssets } from "@/lib/audit/teardown";

interface AuditResultsViewProps {
  audit: AuditResult;
  onSaveToProspects: (audit: AuditResult) => Promise<void>;
  onOpenTeardown: (audit: AuditResult) => void;
  onOpenProposal: (audit: AuditResult) => void;
  savingProspect?: boolean;
  savedProspect?: boolean;
}

function fmtMs(val?: number | null): string {
  if (val === undefined || val === null) return "—";
  return val >= 1000 ? `${(val / 1000).toFixed(2)}s` : `${Math.round(val)}ms`;
}

function ratingStyles(rating?: MetricRating): {
  badge: string;
  text: string;
  label: string;
} {
  switch (rating) {
    case "good":
      return {
        badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
        text: "text-emerald-400",
        label: "GOOD",
      };
    case "needs-improvement":
      return {
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        text: "text-amber-400",
        label: "NEEDS WORK",
      };
    case "poor":
      return {
        badge: "bg-rose-500/15 text-rose-300 border-rose-500/30",
        text: "text-rose-400",
        label: "POOR",
      };
    default:
      return {
        badge: "bg-zinc-800 text-zinc-400 border-zinc-700",
        text: "text-zinc-300",
        label: "NO FIELD",
      };
  }
}

function severityBadge(sev: Finding["severity"]): string {
  if (sev === "critical") return "bg-rose-500/15 text-rose-300 border-rose-500/30";
  if (sev === "high") return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  return "bg-sky-500/15 text-sky-300 border-sky-500/30";
}

function gradeBadge(grade: AuditResult["opportunityGrade"]): string {
  if (grade.startsWith("A")) return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
  if (grade.startsWith("B")) return "bg-sky-500/20 text-sky-300 border-sky-500/40";
  if (grade.startsWith("C")) return "bg-amber-500/20 text-amber-300 border-amber-500/40";
  return "bg-zinc-800 text-zinc-300 border-zinc-700";
}

export function AuditResultsView({
  audit,
  onSaveToProspects,
  onOpenTeardown,
  onOpenProposal,
  savingProspect,
  savedProspect,
}: AuditResultsViewProps) {
  const [expandedFinding, setExpandedFinding] = useState<string | null>(
    audit.top3Findings[0]?.id ?? null,
  );
  const [copiedReport, setCopiedReport] = useState(false);

  const handleCopyMarkdown = () => {
    const assets = generateTeardownAssets(audit);
    navigator.clipboard.writeText(assets.fullReportMarkdown);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const routerBadge =
    audit.nextjs.routerType === "app-router"
      ? "Next.js App Router"
      : audit.nextjs.routerType === "pages-router"
        ? "Next.js Pages Router"
        : audit.nextjs.routerType === "hybrid"
          ? "Next.js Hybrid Router"
          : audit.nextjs.isNextJs
            ? "Next.js Detected"
            : "Non-Next.js / Unconfirmed";

  const subTotal = Math.max(
    1,
    audit.lcpSubparts.ttfbMs +
      audit.lcpSubparts.resourceLoadDelayMs +
      audit.lcpSubparts.resourceLoadDurationMs +
      audit.lcpSubparts.elementRenderDelayMs,
  );

  const subpartSegments = [
    {
      key: "ttfb" as const,
      label: "TTFB",
      ms: audit.lcpSubparts.ttfbMs,
      pct: Math.round((audit.lcpSubparts.ttfbMs / subTotal) * 100),
      color: "bg-indigo-500",
      textColor: "text-indigo-300",
      hint: "Server compute, DB waterfalls, or SSR cache bypass",
    },
    {
      key: "resource-load-delay" as const,
      label: "Resource Load Delay",
      ms: audit.lcpSubparts.resourceLoadDelayMs,
      pct: Math.round((audit.lcpSubparts.resourceLoadDelayMs / subTotal) * 100),
      color: "bg-amber-500",
      textColor: "text-amber-300",
      hint: "LCP image discovered late (lazy-loaded, CSS bg, or client-rendered)",
    },
    {
      key: "resource-load-duration" as const,
      label: "Resource Load Duration",
      ms: audit.lcpSubparts.resourceLoadDurationMs,
      pct: Math.round((audit.lcpSubparts.resourceLoadDurationMs / subTotal) * 100),
      color: "bg-sky-500",
      textColor: "text-sky-300",
      hint: "Oversized image bytes, missing AVIF/WebP or CDN edge",
    },
    {
      key: "element-render-delay" as const,
      label: "Element Render Delay",
      ms: audit.lcpSubparts.elementRenderDelayMs,
      pct: Math.round((audit.lcpSubparts.elementRenderDelayMs / subTotal) * 100),
      color: "bg-rose-500",
      textColor: "text-rose-300",
      hint: "Render-blocking head scripts/CSS, webfonts, or hydration lock",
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
      labLabel: "Lab TBT (INP proxy)",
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
      labLabel: "Live Server TTFB",
      labVal: fmtMs(audit.lab.ttfbMs ?? audit.nextjs.measuredTtfbMs),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Header Card */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  audit.nextjs.isNextJs
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-zinc-700 bg-zinc-800 text-zinc-300"
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                {routerBadge}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-xs text-zinc-300">
                <Server className="h-3 w-3 text-zinc-400" />
                {audit.nextjs.hostingPlatform}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-xs uppercase text-zinc-300">
                {audit.strategy}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${gradeBadge(audit.opportunityGrade)}`}
              >
                Lead: {audit.opportunityGrade}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <h2 className="truncate text-xl font-bold text-white">{audit.normalizedUrl}</h2>
              <a
                href={audit.normalizedUrl}
                target="_blank"
                rel="noreferrer"
                className="text-zinc-400 hover:text-zinc-200"
                title="Open URL"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>

            <p className="text-xs text-zinc-400">
              Audited {new Date(audit.auditedAt).toLocaleString()} · HTTP {audit.nextjs.statusCode} ·{" "}
              {audit.nextjs.redirectCount} redirect(s) · Field source:{" "}
              <span className="font-mono text-zinc-300">{audit.field.source}</span>
              {audit.lab.performanceScore !== undefined && (
                <>
                  {" "}
                  · Lighthouse Performance:{" "}
                  <span className="font-semibold text-white">{audit.lab.performanceScore}/100</span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-2 flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2">
              <div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Health
                </div>
                <div
                  className={`text-2xl font-bold leading-none ${
                    audit.healthScore >= 80
                      ? "text-emerald-400"
                      : audit.healthScore >= 55
                        ? "text-amber-400"
                        : "text-rose-400"
                  }`}
                >
                  {audit.healthScore}
                </div>
              </div>
              <div className="h-7 w-px bg-zinc-800" />
              <div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  CWV Field
                </div>
                <div className="text-xs font-semibold">
                  {audit.field.overallPass === true ? (
                    <span className="text-emerald-400">PASS</span>
                  ) : audit.field.overallPass === false ? (
                    <span className="text-rose-400">FAILING</span>
                  ) : (
                    <span className="text-zinc-400">NO CRUX</span>
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={() => onSaveToProspects(audit)}
              disabled={savingProspect}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
            >
              {savedProspect ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  Saved
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5 text-emerald-400" />
                  Save Prospect
                </>
              )}
            </button>

            <button
              onClick={() => onOpenTeardown(audit)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25"
            >
              <Video className="h-3.5 w-3.5" />
              Loom Teardown
            </button>

            <button
              onClick={() => onOpenProposal(audit)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25"
            >
              <DollarSign className="h-3.5 w-3.5" />
              ROI Proposal
            </button>

            <button
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
            >
              <Copy className="h-3.5 w-3.5" />
              {copiedReport ? "Copied .md!" : "Copy Report"}
            </button>
          </div>
        </div>

        {audit.apiStatus.warnings.length > 0 && (
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-1">
                {audit.apiStatus.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CWV Field vs Lab Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cwvCards.map((c) => {
          const st = ratingStyles(c.fieldRating);
          return (
            <div
              key={c.name}
              className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-bold text-white">{c.name}</span>
                    <span className="ml-1.5 text-[11px] text-zinc-500">{c.target}</span>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.badge}`}
                  >
                    {st.label}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-400">{c.full}</p>

                <div className="mt-3 flex items-baseline justify-between">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Field p75 (28d)
                    </div>
                    <div className={`text-2xl font-bold font-mono ${st.text}`}>{c.fieldVal}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                      {c.labLabel}
                    </div>
                    <div className="text-base font-semibold font-mono text-zinc-200">
                      {c.labVal}
                    </div>
                  </div>
                </div>
              </div>

              {c.dist ? (
                <div className="mt-3 space-y-1">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="bg-emerald-500"
                      style={{ width: `${c.dist.good}%` }}
                      title={`Good: ${c.dist.good}%`}
                    />
                    <div
                      className="bg-amber-500"
                      style={{ width: `${c.dist.needsImprovement}%` }}
                      title={`Needs improvement: ${c.dist.needsImprovement}%`}
                    />
                    <div
                      className="bg-rose-500"
                      style={{ width: `${c.dist.poor}%` }}
                      title={`Poor: ${c.dist.poor}%`}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-zinc-500">
                    <span>{c.dist.good}% good</span>
                    <span>{c.dist.poor}% poor</span>
                  </div>
                </div>
              ) : (
                <div className="mt-3 text-[11px] text-zinc-500">
                  {audit.field.available
                    ? "Metric not reported in CrUX"
                    : "Add Google API key for CrUX distribution"}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* LCP 4-Subparts Diagnostic Breakdown */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="h-5 w-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-white">
                LCP 4-Subpart Attribution ({fmtMs(audit.lcpSubparts.totalMs)} total)
              </h3>
              <p className="text-xs text-zinc-400">
                Playbook Week 1 core skill: isolate which phase owns the LCP budget (source:{" "}
                <span className="font-mono text-zinc-300">{audit.lcpSubparts.source}</span>)
              </p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
            Dominant:{" "}
            {subpartSegments.find((s) => s.key === audit.lcpSubparts.dominantPart)?.label}
          </span>
        </div>

        <div className="mt-4 flex h-5 w-full overflow-hidden rounded-lg bg-zinc-800">
          {subpartSegments.map((seg) => (
            <div
              key={seg.key}
              className={`${seg.color} flex items-center justify-center text-[10px] font-bold text-zinc-950 transition-all`}
              style={{ width: `${Math.max(seg.pct, 4)}%` }}
              title={`${seg.label}: ${fmtMs(seg.ms)} (${seg.pct}%)`}
            >
              {seg.pct >= 12 ? `${seg.pct}%` : ""}
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {subpartSegments.map((seg) => {
            const isDom = seg.key === audit.lcpSubparts.dominantPart;
            return (
              <div
                key={seg.key}
                className={`rounded-lg border p-3 ${
                  isDom
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : "border-zinc-800 bg-zinc-950/50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <span className={`h-2.5 w-2.5 rounded-sm ${seg.color}`} />
                    {seg.label}
                  </span>
                  <span className={`font-mono text-xs font-bold ${seg.textColor}`}>
                    {fmtMs(seg.ms)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">{seg.hint}</p>
              </div>
            );
          })}
        </div>

        {audit.lcpSubparts.lcpElementSnippet && (
          <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs">
            <span className="mr-2 font-semibold text-zinc-400">LCP Element:</span>
            <code className="break-all text-emerald-300">{audit.lcpSubparts.lcpElementSnippet}</code>
          </div>
        )}
      </div>

      {/* Prioritized Findings (ICE Matrix) */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-400" />
            <div>
              <h3 className="text-sm font-semibold text-white">
                Ranked Engineering Root Causes ({audit.findings.length})
              </h3>
              <p className="text-xs text-zinc-400">
                Sorted by Playbook ICE Priority Score = (Impact × Confidence) ÷ Effort. Top 3 form
                your Rescue PR scope.
              </p>
            </div>
          </div>
        </div>

        {audit.findings.length === 0 ? (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
            No major critical bottlenecks detected on this URL. Check other revenue templates (PDP,
            collection, checkout) or run with a Google PSI/CrUX API key for field validation.
          </div>
        ) : (
          <div className="space-y-3">
            {audit.findings.map((finding, idx) => {
              const isOpen = expandedFinding === finding.id;
              const isTop3 = idx < 3;
              return (
                <div
                  key={finding.id}
                  className={`rounded-xl border transition ${
                    isTop3
                      ? "border-zinc-700 bg-zinc-950/70"
                      : "border-zinc-800/80 bg-zinc-950/40"
                  }`}
                >
                  <button
                    onClick={() => setExpandedFinding(isOpen ? null : finding.id)}
                    className="flex w-full items-start justify-between gap-4 p-4 text-left"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-zinc-800 font-mono text-xs font-bold text-zinc-200">
                          #{idx + 1}
                        </span>
                        {isTop3 && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                            Top 3 Fix
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${severityBadge(finding.severity)}`}
                        >
                          {finding.severity}
                        </span>
                        <span className="rounded border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] text-zinc-300">
                          {finding.category}
                        </span>
                        <span className="text-xs font-medium text-emerald-400">
                          {finding.expectedGain}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-white">{finding.title}</h4>
                      <p className="text-xs text-zinc-400">{finding.symptom}</p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="text-right">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                          ICE Score
                        </div>
                        <div className="font-mono text-lg font-bold text-amber-300">
                          {finding.priorityScore}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          I:{finding.impact} C:{finding.confidence} E:{finding.effort}
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-zinc-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-zinc-400" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="space-y-4 border-t border-zinc-800/80 px-4 py-4 text-xs">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-1.5">
                          <div className="font-semibold uppercase tracking-wider text-zinc-400">
                            Observed Evidence
                          </div>
                          <ul className="list-disc space-y-1 pl-4 text-zinc-200">
                            {finding.evidence.map((ev, i) => (
                              <li key={i}>{ev}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <div className="font-semibold uppercase tracking-wider text-zinc-400">
                              Root Cause
                            </div>
                            <p className="mt-1 text-zinc-300">{finding.rootCause}</p>
                          </div>
                          <div>
                            <div className="font-semibold uppercase tracking-wider text-emerald-400">
                              Recommended Next.js Fix ({finding.estimatedHours})
                            </div>
                            <p className="mt-1 text-zinc-200">{finding.nextJsFix}</p>
                          </div>
                        </div>
                      </div>

                      {finding.codeHint && (
                        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3">
                          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                            <Code2 className="h-3.5 w-3.5 text-emerald-400" />
                            Implementation Pattern
                          </div>
                          <pre className="overflow-x-auto text-xs text-emerald-300">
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
      </div>

      {/* Next.js Deep Telemetry Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Caching & Payloads */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">
              Next.js Caching, Hydration & Payload Telemetry
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-zinc-400">HTML Document</div>
              <div className="mt-1 font-mono text-base font-bold text-white">
                {audit.nextjs.htmlSizeKb} KB
              </div>
              <div className="text-[11px] text-zinc-500">
                Encoding: {audit.nextjs.contentEncoding ?? "uncompressed"}
              </div>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-zinc-400">
                {audit.nextjs.payloads.nextDataKb > 0
                  ? "__NEXT_DATA__ Payload"
                  : "RSC __next_f Stream"}
              </div>
              <div
                className={`mt-1 font-mono text-base font-bold ${
                  Math.max(audit.nextjs.payloads.nextDataKb, audit.nextjs.payloads.rscFlightKb) >
                  128
                    ? "text-rose-400"
                    : "text-emerald-400"
                }`}
              >
                {audit.nextjs.payloads.nextDataKb > 0
                  ? `${audit.nextjs.payloads.nextDataKb} KB`
                  : `${audit.nextjs.payloads.rscFlightKb} KB`}
              </div>
              <div className="text-[11px] text-zinc-500">
                {audit.nextjs.payloads.rscChunkCount > 0
                  ? `${audit.nextjs.payloads.rscChunkCount} RSC flight chunks`
                  : "Threshold warning: >128 KB"}
              </div>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-zinc-400">Sampled /_next/static JS</div>
              <div className="mt-1 font-mono text-base font-bold text-white">
                {audit.lab.totalJsKb !== undefined
                  ? `${audit.lab.totalJsKb} KB`
                  : `${audit.nextjs.payloads.sampledNextJsChunksKb} KB`}
              </div>
              <div className="text-[11px] text-zinc-500">
                {audit.lab.unusedJsKb !== undefined
                  ? `${audit.lab.unusedJsKb} KB unused JS (Lab)`
                  : `${audit.nextjs.payloads.nextJsChunkCount} Next.js chunks linked`}
              </div>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-zinc-400">Cache Status</div>
              <div
                className={`mt-1 font-mono text-base font-bold ${
                  audit.nextjs.cacheHeaders.isCacheHit
                    ? "text-emerald-400"
                    : audit.nextjs.cacheHeaders.isDynamicBypass
                      ? "text-amber-400"
                      : "text-zinc-300"
                }`}
              >
                {audit.nextjs.cacheHeaders.xVercelCache ||
                  audit.nextjs.cacheHeaders.xNextjsCache ||
                  (audit.nextjs.cacheHeaders.isDynamicBypass ? "BYPASS / NO-STORE" : "UNSET")}
              </div>
              <div className="truncate text-[11px] text-zinc-500" title={audit.nextjs.cacheHeaders.cacheControl ?? ""}>
                {audit.nextjs.cacheHeaders.cacheControl ?? "No Cache-Control header"}
              </div>
            </div>
          </div>

          {audit.nextjs.detectedSignals.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Detected Framework Signals
              </div>
              <div className="flex flex-wrap gap-1.5">
                {audit.nextjs.detectedSignals.map((sig, i) => (
                  <span
                    key={i}
                    className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-300"
                  >
                    {sig}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Third-Party Scripts, Images & Fonts */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-400" />
              <h3 className="text-sm font-semibold text-white">
                Third-Party INP Risks, Images & Fonts
              </h3>
            </div>
            <span className="text-xs text-zinc-400">
              {audit.nextjs.scripts.thirdPartyCount} 3P script(s) ·{" "}
              {audit.nextjs.scripts.renderBlockingHead} blocking
            </span>
          </div>

          {audit.nextjs.scripts.thirdParties.length > 0 ? (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950/70">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 text-[10px] uppercase text-zinc-500">
                  <tr>
                    <th className="px-3 py-2">Vendor</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2">INP Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {audit.nextjs.scripts.thirdParties.map((tp, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-1.5 font-medium text-zinc-200">{tp.name}</td>
                      <td className="px-3 py-1.5 text-zinc-400">{tp.category}</td>
                      <td className="px-3 py-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            tp.inpRisk === "high"
                              ? "bg-rose-500/15 text-rose-300"
                              : tp.inpRisk === "medium"
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-zinc-800 text-zinc-400"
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
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5 text-xs text-zinc-400">
              No heavy marketing/chat third-party tags detected in initial HTML (note: some tags
              inject dynamically after hydration — check DevTools Network).
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <ImageIcon className="h-3.5 w-3.5 text-amber-400" />
                Image Audit ({audit.nextjs.images.totalImages})
              </div>
              <p className="text-[11px] text-zinc-400">
                next/image: <strong className="text-zinc-200">{audit.nextjs.images.usesNextImageCount}</strong>
              </p>
              <p className="text-[11px] text-zinc-400">
                Lazy hero images:{" "}
                <strong
                  className={
                    audit.nextjs.images.lazyLoadedHeroCandidates > 0
                      ? "text-rose-400"
                      : "text-emerald-400"
                  }
                >
                  {audit.nextjs.images.lazyLoadedHeroCandidates}
                </strong>
              </p>
              <p className="text-[11px] text-zinc-400">
                Missing dimensions:{" "}
                <strong
                  className={
                    audit.nextjs.images.missingDimensionsCount > 0
                      ? "text-amber-400"
                      : "text-emerald-400"
                  }
                >
                  {audit.nextjs.images.missingDimensionsCount}
                </strong>
              </p>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <Type className="h-3.5 w-3.5 text-sky-400" />
                Font & Head Audit
              </div>
              <p className="text-[11px] text-zinc-400">
                next/font detected:{" "}
                <strong
                  className={
                    audit.nextjs.fonts.usesNextFont ? "text-emerald-400" : "text-amber-400"
                  }
                >
                  {audit.nextjs.fonts.usesNextFont ? "Yes" : "No"}
                </strong>
              </p>
              <p className="text-[11px] text-zinc-400">
                External Google Fonts:{" "}
                <strong
                  className={
                    audit.nextjs.fonts.externalGoogleFontsLinks > 0
                      ? "text-rose-400"
                      : "text-emerald-400"
                  }
                >
                  {audit.nextjs.fonts.externalGoogleFontsLinks}
                </strong>
              </p>
              <p className="text-[11px] text-zinc-400">
                Blocking head CSS/JS:{" "}
                <strong className="text-zinc-200">
                  {audit.nextjs.stylesheets.renderBlockingHead} CSS /{" "}
                  {audit.nextjs.scripts.renderBlockingHead} JS
                </strong>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Unused icon suppressions via minimal metadata footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/70 bg-zinc-900/30 px-4 py-2.5 text-[11px] text-zinc-500">
        <span className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-emerald-500" />
          Lab vs Field note: CrUX field metrics reflect a 28-day rolling window of real Chrome
          users; lab metrics reflect a single synthetic run.
        </span>
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Globe className="h-3 w-3" /> {audit.origin}
          </span>
          <span className="inline-flex items-center gap-1">
            <Database className="h-3 w-3" /> PSI: {audit.apiStatus.psiStatus}
          </span>
          <span className="inline-flex items-center gap-1">
            <FileText className="h-3 w-3" /> CrUX: {audit.apiStatus.cruxStatus}
          </span>
        </span>
      </div>
    </div>
  );
}
