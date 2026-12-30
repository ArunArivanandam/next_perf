"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  GitCompare,
  Info,
  Monitor,
  RotateCcw,
  Server,
  Smartphone,
} from "lucide-react";
import {
  buildAuditChecklist,
  computeBottleneckTriage,
  detectFieldLabDiscrepancies,
} from "@/lib/audit/diagnostics";
import type { AuditResult, CruxHistoryPoint } from "@/lib/audit/types";

function fmtMs(val?: number | null): string {
  if (val === undefined || val === null) return "—";
  return val >= 1000 ? `${(val / 1000).toFixed(2)}s` : `${Math.round(val)}ms`;
}

function fmtDeltaMs(delta?: number): { text: string; tone: "ok" | "bad" | "muted" } {
  if (delta === undefined || delta === 0) return { text: "0ms", tone: "muted" };
  const sign = delta > 0 ? "+" : "-";
  const abs = Math.abs(delta);
  const formatted = abs >= 1000 ? `${(abs / 1000).toFixed(2)}s` : `${Math.round(abs)}ms`;
  return {
    text: `${sign}${formatted}`,
    tone: delta < 0 ? "ok" : "bad",
  };
}

function fmtDeltaCls(delta?: number): { text: string; tone: "ok" | "bad" | "muted" } {
  if (delta === undefined || Math.abs(delta) < 0.001) return { text: "0.00", tone: "muted" };
  const sign = delta > 0 ? "+" : "-";
  return {
    text: `${sign}${Math.abs(delta).toFixed(3)}`,
    tone: delta < 0 ? "ok" : "bad",
  };
}

function shortenUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const path = u.pathname.length > 48 ? `…${u.pathname.slice(-45)}` : u.pathname;
    return `${u.hostname}${path}`;
  } catch {
    return raw.length > 64 ? `${raw.slice(0, 61)}…` : raw;
  }
}

/* -------------------------------------------------------------------------- */
/* 0. 7-Stage Playbook Audit Checklist Strip (Field -> Data)                  */
/* -------------------------------------------------------------------------- */

export function PlaybookChecklistBar({ audit }: { audit: AuditResult }) {
  const stages =
    audit.checklist ??
    buildAuditChecklist(
      audit.field,
      audit.lab,
      audit.nextjs,
      audit.lcpSubparts,
      audit.findings,
    );

  const statusMeta = (status: "pass" | "warn" | "fail" | "manual") => {
    switch (status) {
      case "pass":
        return { dot: "bg-ok", text: "text-ok", label: "Pass" };
      case "warn":
        return { dot: "bg-warn", text: "text-warn", label: "Warn" };
      case "fail":
        return { dot: "bg-bad", text: "text-bad", label: "Fail" };
      default:
        return { dot: "bg-line-strong", text: "text-ink-muted", label: "Manual" };
    }
  };

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-5 py-2.5">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-3.5 w-3.5 text-ink-secondary" />
          <h3 className="text-xs font-semibold tracking-tight text-ink">
            7-Stage Playbook Audit Checklist
          </h3>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
          Field → Lab → Network → Bundle → Render → Server → Data
        </span>
      </div>

      <div className="grid grid-cols-2 divide-x divide-y divide-line sm:grid-cols-4 lg:grid-cols-7 lg:divide-y-0">
        {stages.map((stage, idx) => {
          const st = statusMeta(stage.status);
          return (
            <div key={stage.id} className="p-3" title={stage.summary}>
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-[10px] text-ink-muted">
                  0{idx + 1}
                </span>
                <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${st.text}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                  {st.label}
                </span>
              </div>
              <div className="mt-1 text-xs font-semibold text-ink">{stage.label}</div>
              <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-ink-secondary">
                {stage.summary}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 0b. Mobile vs. Desktop CrUX Comparison Strip                               */
/* -------------------------------------------------------------------------- */

export function MobileDesktopSplitCard({ audit }: { audit: AuditResult }) {
  const alt = audit.field.alternateFormFactor;
  if (!audit.field.available || !alt?.available) return null;

  const mobile =
    audit.field.formFactor === "mobile"
      ? {
          pass: audit.field.overallPass,
          lcp: audit.field.lcp?.p75,
          inp: audit.field.inp?.p75,
          cls: audit.field.cls?.p75,
          ttfb: audit.field.ttfb?.p75,
        }
      : {
          pass: alt.overallPass,
          lcp: alt.lcpMs,
          inp: alt.inpMs,
          cls: alt.cls,
          ttfb: alt.ttfbMs,
        };

  const desktop =
    audit.field.formFactor === "desktop"
      ? {
          pass: audit.field.overallPass,
          lcp: audit.field.lcp?.p75,
          inp: audit.field.inp?.p75,
          cls: audit.field.cls?.p75,
          ttfb: audit.field.ttfb?.p75,
        }
      : {
          pass: alt.overallPass,
          lcp: alt.lcpMs,
          inp: alt.inpMs,
          cls: alt.cls,
          ttfb: alt.ttfbMs,
        };

  let verdict = "Comparing real-user Mobile vs. Desktop CrUX telemetry.";
  let verdictTone = "text-ink-secondary";
  if (mobile.pass === false && desktop.pass === true) {
    verdict = "Mobile-only CWV failure — likely CPU, JS hydration, network, or responsive image bound.";
    verdictTone = "text-warn";
  } else if (mobile.pass === false && desktop.pass === false) {
    verdict = "Failing on both Mobile & Desktop — indicates server/caching or core architecture bottleneck.";
    verdictTone = "text-bad";
  } else if (mobile.pass === true && desktop.pass === false) {
    verdict = "Desktop-only failure — inspect large-viewport hero assets or desktop-only interactive widgets.";
    verdictTone = "text-warn";
  } else if (mobile.pass === true && desktop.pass === true) {
    verdict = "Passing 28-day CrUX Core Web Vitals across both Mobile and Desktop.";
    verdictTone = "text-ok";
  }

  const rows = [
    { label: "Mobile", icon: Smartphone, data: mobile, isCurrent: audit.strategy === "mobile" },
    { label: "Desktop", icon: Monitor, data: desktop, isCurrent: audit.strategy === "desktop" },
  ];

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-5 py-3">
        <span className="text-xs font-semibold tracking-tight text-ink">
          Mobile vs. Desktop CrUX Comparison
        </span>
        <span className={`text-[11px] font-medium ${verdictTone}`}>{verdict}</span>
      </div>

      <div className="grid divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {rows.map((r) => {
          const Icon = r.icon;
          return (
            <div key={r.label} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Icon className="h-3.5 w-3.5 text-ink-secondary" />
                  {r.label}
                  {r.isCurrent && (
                    <span className="rounded-sm bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-normal text-ink-muted">
                      Active
                    </span>
                  )}
                </span>
                <span
                  className={`font-mono text-[11px] font-medium ${
                    r.data.pass === true
                      ? "text-ok"
                      : r.data.pass === false
                        ? "text-bad"
                        : "text-ink-muted"
                  }`}
                >
                  {r.data.pass === true ? "Pass" : r.data.pass === false ? "Failing" : "Partial"}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                <div>
                  <div className="text-[10px] text-ink-muted">LCP</div>
                  <div className={r.data.lcp && r.data.lcp > 2500 ? "font-semibold text-bad" : "text-ink"}>
                    {fmtMs(r.data.lcp)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-ink-muted">INP</div>
                  <div className={r.data.inp && r.data.inp > 200 ? "font-semibold text-bad" : "text-ink"}>
                    {fmtMs(r.data.inp)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-ink-muted">CLS</div>
                  <div className={r.data.cls && r.data.cls > 0.1 ? "font-semibold text-bad" : "text-ink"}>
                    {r.data.cls !== undefined ? r.data.cls : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-ink-muted">TTFB</div>
                  <div className={r.data.ttfb && r.data.ttfb > 800 ? "font-semibold text-warn" : "text-ink"}>
                    {fmtMs(r.data.ttfb)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Before / After 28-Day Re-Measurement Delta Card                         */
/* -------------------------------------------------------------------------- */

export function BaselineDeltaCard({
  baseline,
  current,
  onSetBaseline,
}: {
  baseline: AuditResult;
  current: AuditResult;
  onSetBaseline?: (audit: AuditResult) => void;
}) {
  const baseLcp = baseline.field.lcp?.p75 ?? baseline.lab.lcpMs;
  const currLcp = current.field.lcp?.p75 ?? current.lab.lcpMs;
  const baseInp = baseline.field.inp?.p75 ?? baseline.lab.tbtMs;
  const currInp = current.field.inp?.p75 ?? current.lab.tbtMs;
  const baseCls = baseline.field.cls?.p75 ?? baseline.lab.cls;
  const currCls = current.field.cls?.p75 ?? current.lab.cls;
  const baseTtfb = baseline.field.ttfb?.p75 ?? baseline.lab.ttfbMs ?? baseline.nextjs.measuredTtfbMs;
  const currTtfb = current.field.ttfb?.p75 ?? current.lab.ttfbMs ?? current.nextjs.measuredTtfbMs;

  const healthDelta = current.healthScore - baseline.healthScore;
  const daysApart = Math.max(
    0,
    Math.round(
      (new Date(current.auditedAt).getTime() - new Date(baseline.auditedAt).getTime()) /
        (1000 * 60 * 60 * 24),
    ),
  );

  const items = [
    {
      label: baseline.field.lcp ? "LCP (Field)" : "LCP (Lab)",
      before: fmtMs(baseLcp),
      after: fmtMs(currLcp),
      delta: baseLcp !== undefined && currLcp !== undefined ? fmtDeltaMs(currLcp - baseLcp) : null,
    },
    {
      label: baseline.field.inp ? "INP (Field)" : "TBT (Lab)",
      before: fmtMs(baseInp),
      after: fmtMs(currInp),
      delta: baseInp !== undefined && currInp !== undefined ? fmtDeltaMs(currInp - baseInp) : null,
    },
    {
      label: "CLS",
      before: baseCls !== undefined ? String(baseCls) : "—",
      after: currCls !== undefined ? String(currCls) : "—",
      delta: baseCls !== undefined && currCls !== undefined ? fmtDeltaCls(currCls - baseCls) : null,
    },
    {
      label: "TTFB",
      before: fmtMs(baseTtfb),
      after: fmtMs(currTtfb),
      delta: fmtDeltaMs(currTtfb - baseTtfb),
    },
    {
      label: "Health Score",
      before: String(baseline.healthScore),
      after: String(current.healthScore),
      delta: {
        text: `${healthDelta > 0 ? "+" : ""}${healthDelta} pts`,
        tone: healthDelta > 0 ? ("ok" as const) : healthDelta < 0 ? ("bad" as const) : ("muted" as const),
      },
    },
  ];

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-5 py-3">
        <div className="flex items-center gap-2">
          <GitCompare className="h-3.5 w-3.5 text-ink-secondary" />
          <h3 className="text-xs font-semibold tracking-tight text-ink">
            Before / After Re-Measurement Delta
          </h3>
          <span className="font-mono text-[11px] text-ink-muted">
            Baseline {new Date(baseline.auditedAt).toLocaleDateString()} → Today
            {daysApart > 0 ? ` (${daysApart}d)` : ""}
          </span>
        </div>
        {onSetBaseline && (
          <button
            type="button"
            onClick={() => onSetBaseline(current)}
            className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
            title="Replace saved baseline with this audit run"
          >
            <RotateCcw className="h-3 w-3" />
            Set Current as Baseline
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 divide-x divide-y divide-line sm:grid-cols-5 sm:divide-y-0">
        {items.map((item) => (
          <div key={item.label} className="p-3.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
              {item.label}
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono text-xs tabular-nums">
              <span className="text-ink-muted line-through">{item.before}</span>
              <span className="text-ink-muted">→</span>
              <span className="font-semibold text-ink">{item.after}</span>
            </div>
            {item.delta && (
              <div
                className={`mt-1 inline-flex items-center gap-0.5 font-mono text-[11px] font-medium tabular-nums ${
                  item.delta.tone === "ok"
                    ? "text-ok"
                    : item.delta.tone === "bad"
                      ? "text-bad"
                      : "text-ink-muted"
                }`}
              >
                {item.delta.tone === "ok" && <ArrowDownRight className="h-3 w-3" />}
                {item.delta.tone === "bad" && <ArrowUpRight className="h-3 w-3" />}
                {item.delta.text}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Frontend vs. Backend Triage + Field vs. Lab Discrepancies               */
/* -------------------------------------------------------------------------- */

export function TriageAndDiscrepancySection({ audit }: { audit: AuditResult }) {
  const triage =
    audit.triage ?? computeBottleneckTriage(audit.field, audit.lab, audit.nextjs, audit.lcpSubparts);
  const discrepancies =
    audit.discrepancies ?? detectFieldLabDiscrepancies(audit.field, audit.lab, audit.nextjs);

  const badgeTone =
    triage.primaryOwner === "healthy"
      ? "border-ok-border bg-ok-bg text-ok"
      : triage.primaryOwner === "backend"
        ? "border-warn-border bg-warn-bg text-warn"
        : triage.primaryOwner === "frontend"
          ? "border-info-border bg-info-bg text-info"
          : "border-bad-border bg-bad-bg text-bad";

  return (
    <section
      className={`grid gap-6 ${discrepancies.length > 0 ? "lg:grid-cols-2" : "lg:grid-cols-1"}`}
    >
      {/* Frontend vs. Backend Bottleneck Triage */}
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Server className="h-3.5 w-3.5 text-ink-secondary" />
            <h3 className="text-sm font-semibold tracking-tight text-ink">
              Frontend vs. Backend Triage
            </h3>
          </div>
          <span className={`rounded-sm border px-2 py-0.5 text-[11px] font-medium ${badgeTone}`}>
            {triage.headline}
          </span>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs leading-relaxed text-ink-secondary">{triage.summary}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-line bg-surface-subtle p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">Backend / Caching</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                  {triage.backendScore}/100
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className={triage.backendScore >= 45 ? "h-full bg-amber-500" : "h-full bg-zinc-500"}
                  style={{ width: `${Math.max(triage.backendScore, 4)}%` }}
                />
              </div>
              {triage.backendSignals.length > 0 ? (
                <ul className="mt-2.5 space-y-1 text-[11px] text-ink-secondary">
                  {triage.backendSignals.slice(0, 3).map((sig, i) => (
                    <li key={i} className="leading-snug">
                      · {sig}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] text-ink-muted">No major server/cache penalties.</p>
              )}
            </div>

            <div className="rounded-md border border-line bg-surface-subtle p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">Frontend / Main Thread</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                  {triage.frontendScore}/100
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className={triage.frontendScore >= 45 ? "h-full bg-rose-500" : "h-full bg-blue-500"}
                  style={{ width: `${Math.max(triage.frontendScore, 4)}%` }}
                />
              </div>
              {triage.frontendSignals.length > 0 ? (
                <ul className="mt-2.5 space-y-1 text-[11px] text-ink-secondary">
                  {triage.frontendSignals.slice(0, 3).map((sig, i) => (
                    <li key={i} className="leading-snug">
                      · {sig}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] text-ink-muted">No major client/hydration penalties.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Field vs. Lab Discrepancies */}
      {discrepancies.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-ink-secondary" />
              <h3 className="text-sm font-semibold tracking-tight text-ink">
                Why Field &amp; Lab Disagree
              </h3>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-ink-muted">
              {discrepancies.length} note{discrepancies.length > 1 ? "s" : ""}
            </span>
          </div>

          <div className="divide-y divide-line">
            {discrepancies.map((d, idx) => (
              <div key={idx} className="space-y-1.5 px-5 py-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    {d.severity === "warn" ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-warn" />
                    ) : (
                      <Info className="h-3.5 w-3.5 text-info" />
                    )}
                    {d.metric}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                    Field <strong className="text-ink">{d.fieldDisplay}</strong> vs Lab{" "}
                    <strong className="text-ink">{d.labDisplay}</strong>
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-ink-secondary">{d.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. CrUX Historical Trend Sparklines + Navigation Types / bfcache           */
/* -------------------------------------------------------------------------- */

function Sparkline({
  values,
  threshold,
  isCls,
}: {
  values: number[];
  threshold: number;
  isCls?: boolean;
}) {
  if (values.length < 2) return null;
  const w = 180;
  const h = 42;
  const pad = 4;
  const maxVal = Math.max(...values, threshold * 1.15, isCls ? 0.15 : 100);
  const minVal = Math.min(...values, 0);
  const range = Math.max(0.001, maxVal - minVal);

  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - minVal) / range) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const threshY = h - pad - ((threshold - minVal) / range) * (h - pad * 2);
  const latest = values[values.length - 1];
  const strokeColor =
    latest <= threshold
      ? "stroke-emerald-600 dark:stroke-emerald-400"
      : "stroke-rose-600 dark:stroke-rose-400";

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-11 w-full overflow-visible" aria-hidden="true">
      <line
        x1={pad}
        x2={w - pad}
        y1={threshY}
        y2={threshY}
        stroke="currentColor"
        strokeDasharray="3 3"
        className="text-line-strong"
        strokeWidth="1"
      />
      <polyline
        fill="none"
        points={pts.join(" ")}
        className={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CruxHistoryAndNavPanel({ audit }: { audit: AuditResult }) {
  const history = audit.field.history;
  const nav = audit.field.navigationTypes;
  const lcpRes = audit.field.lcpResourceType;

  if (!history?.available && !nav && !lcpRes) return null;

  const seriesCards: Array<{
    label: string;
    threshold: number;
    thresholdLabel: string;
    isCls?: boolean;
    values: number[];
    latest: string;
    delta: { text: string; tone: "ok" | "bad" | "muted" };
  }> = [];

  if (history?.available) {
    const extract = (fn: (p: CruxHistoryPoint) => number | undefined) =>
      history.points.map(fn).filter((v): v is number => v !== undefined);

    const lcpVals = extract((p) => p.lcpMs);
    if (lcpVals.length >= 2) {
      seriesCards.push({
        label: "LCP p75",
        threshold: 2500,
        thresholdLabel: "2.5s",
        values: lcpVals,
        latest: fmtMs(lcpVals[lcpVals.length - 1]),
        delta: fmtDeltaMs(history.deltas?.lcpMs),
      });
    }
    const inpVals = extract((p) => p.inpMs);
    if (inpVals.length >= 2) {
      seriesCards.push({
        label: "INP p75",
        threshold: 200,
        thresholdLabel: "200ms",
        values: inpVals,
        latest: fmtMs(inpVals[inpVals.length - 1]),
        delta: fmtDeltaMs(history.deltas?.inpMs),
      });
    }
    const clsVals = extract((p) => p.cls);
    if (clsVals.length >= 2) {
      seriesCards.push({
        label: "CLS p75",
        threshold: 0.1,
        thresholdLabel: "0.10",
        isCls: true,
        values: clsVals,
        latest: String(clsVals[clsVals.length - 1]),
        delta: fmtDeltaCls(history.deltas?.cls),
      });
    }
    const ttfbVals = extract((p) => p.ttfbMs);
    if (ttfbVals.length >= 2) {
      seriesCards.push({
        label: "TTFB p75",
        threshold: 800,
        thresholdLabel: "800ms",
        values: ttfbVals,
        latest: fmtMs(ttfbVals[ttfbVals.length - 1]),
        delta: fmtDeltaMs(history.deltas?.ttfbMs),
      });
    }
  }

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-ink">
            CrUX Rolling History &amp; Real-User Navigation Context
          </h3>
          {history?.available && history.points.length >= 2 && (
            <p className="mt-0.5 text-xs text-ink-secondary">
              {history.points.length} weekly 28-day windows ({history.points[0].endDate} →{" "}
              {history.points[history.points.length - 1].endDate}) · source:{" "}
              <span className="font-mono text-ink">{history.source}</span>
            </p>
          )}
        </div>
        <span className="font-mono text-[11px] text-ink-muted">Dashed line = Good threshold</span>
      </div>

      {seriesCards.length > 0 && (
        <div className="grid divide-y divide-line border-b border-line sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
          {seriesCards.map((c) => (
            <div key={c.label} className="p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-ink">{c.label}</span>
                <span
                  className={`font-mono text-[11px] font-medium tabular-nums ${
                    c.delta.tone === "ok"
                      ? "text-ok"
                      : c.delta.tone === "bad"
                        ? "text-bad"
                        : "text-ink-muted"
                  }`}
                >
                  {c.delta.text}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-mono text-lg font-semibold tabular-nums text-ink">
                  {c.latest}
                </span>
                <span className="font-mono text-[10px] text-ink-muted">≤ {c.thresholdLabel}</span>
              </div>
              <div className="mt-2">
                <Sparkline values={c.values} threshold={c.threshold} isCls={c.isCls} />
              </div>
            </div>
          ))}
        </div>
      )}

      {(nav || lcpRes) && (
        <div className="grid gap-4 bg-surface-subtle px-5 py-3.5 text-xs sm:grid-cols-2">
          {nav && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-medium text-ink">Navigation Types</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                Navigate {nav.navigate}%
              </span>
              <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                Cache {nav.navigateCache}%
              </span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  nav.backForward > 5 && nav.backForwardCache < 2 ? "text-warn" : "text-ok"
                }`}
              >
                bfcache {nav.backForwardCache}%
              </span>
              <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                Reload {nav.reload}%
              </span>
              {nav.prerender > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-ok">
                  Prerender {nav.prerender}%
                </span>
              )}
            </div>
          )}

          {lcpRes && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:justify-end">
              <span className="font-medium text-ink">Field LCP Resource</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                Image {lcpRes.imagePct}%
              </span>
              <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                Text {lcpRes.textPct}%
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Main-Thread, Long Tasks, Post-Hydration 3P, CLS & Coverage Deep Dive    */
/* -------------------------------------------------------------------------- */

type DeepTab =
  | "long-tasks"
  | "main-thread"
  | "third-party"
  | "network-fonts"
  | "cls-blocking"
  | "bundle-images";

const RESOURCE_COLORS: Record<string, string> = {
  script: "bg-amber-500",
  image: "bg-blue-600 dark:bg-blue-400",
  font: "bg-purple-600 dark:bg-purple-400",
  stylesheet: "bg-emerald-600 dark:bg-emerald-400",
  document: "bg-zinc-700 dark:bg-zinc-300",
  media: "bg-rose-600 dark:bg-rose-400",
  other: "bg-zinc-400 dark:bg-zinc-500",
};

export function DeepDiagnosticsPanel({ audit }: { audit: AuditResult }) {
  const lab = audit.lab;
  const hasLongTasks = lab.longTasks && lab.longTasks.length > 0;
  const hasMainThread =
    (lab.mainThreadBreakdown && lab.mainThreadBreakdown.length > 0) ||
    (lab.scriptBootupItems && lab.scriptBootupItems.length > 0);
  const hasThirdPartyLab = lab.thirdPartySummary && lab.thirdPartySummary.length > 0;
  const hasNetworkOrFonts =
    (lab.resourceSummary && lab.resourceSummary.length > 0) ||
    Boolean(lab.criticalChain) ||
    (lab.fontDisplayIssues && lab.fontDisplayIssues.length > 0) ||
    (lab.bfcacheFailureReasons && lab.bfcacheFailureReasons.length > 0) ||
    (lab.preconnectOpportunities && lab.preconnectOpportunities.length > 0);
  const hasClsOrBlocking =
    (lab.clsCulprits && lab.clsCulprits.length > 0) ||
    (lab.renderBlockingResources && lab.renderBlockingResources.length > 0);
  const hasBundleOrImages =
    (lab.unusedJsItems && lab.unusedJsItems.length > 0) ||
    (lab.unusedCssItems && lab.unusedCssItems.length > 0) ||
    (lab.imageOpportunities && lab.imageOpportunities.length > 0) ||
    (lab.bundleIssues && lab.bundleIssues.length > 0) ||
    Boolean(lab.cacheTtlIssueCount);

  const tabs: Array<{ id: DeepTab; label: string; count?: number }> = [
    { id: "long-tasks", label: "Long Tasks", count: lab.longTasks?.length || 0 },
    {
      id: "main-thread",
      label: "Main Thread & JS",
      count: lab.scriptBootupItems?.length || lab.mainThreadBreakdown?.length || 0,
    },
    {
      id: "third-party",
      label: "3P Blocking",
      count: lab.thirdPartySummary?.length || 0,
    },
    {
      id: "network-fonts",
      label: "Network, Fonts & BFCache",
      count:
        (lab.fontDisplayIssues?.length || 0) +
        (lab.bfcacheFailureReasons?.length || 0) +
        (lab.preconnectOpportunities?.length || 0),
    },
    {
      id: "cls-blocking",
      label: "CLS & Blocking",
      count: (lab.clsCulprits?.length || 0) + (lab.renderBlockingResources?.length || 0),
    },
    {
      id: "bundle-images",
      label: "Coverage & Images",
      count:
        (lab.unusedJsItems?.length || 0) +
        (lab.unusedCssItems?.length || 0) +
        (lab.imageOpportunities?.length || 0) +
        (lab.bundleIssues?.length || 0),
    },
  ];

  const defaultTab: DeepTab = hasLongTasks
    ? "long-tasks"
    : hasThirdPartyLab
      ? "third-party"
      : hasNetworkOrFonts
        ? "network-fonts"
        : hasMainThread
          ? "main-thread"
          : hasClsOrBlocking
            ? "cls-blocking"
            : "bundle-images";

  const [activeTab, setActiveTab] = useState<DeepTab>(defaultTab);

  if (
    !lab.available &&
    !hasLongTasks &&
    !hasMainThread &&
    !hasThirdPartyLab &&
    !hasNetworkOrFonts &&
    !hasClsOrBlocking &&
    !hasBundleOrImages
  ) {
    return null;
  }

  const maxMtMs = Math.max(1, ...(lab.mainThreadBreakdown || []).map((m) => m.durationMs));
  const coreResources = (lab.resourceSummary || []).filter(
    (r) => r.resourceType !== "third-party" && r.transferKb > 0,
  );
  const totalCoreResourceKb = Math.max(
    1,
    coreResources.reduce((s, r) => s + r.transferKb, 0),
  );

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Cpu className="h-3.5 w-3.5 text-ink-secondary" />
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-ink">
              INP, Main-Thread &amp; Asset Attribution
            </h3>
            <p className="text-[11px] text-ink-secondary">
              Lighthouse execution traces, post-hydration third-party blocking, CLS culprits, and
              unused code coverage
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-ink-secondary">
          {lab.mainThreadWorkMs !== undefined && (
            <span>
              Main-thread <strong className="text-ink">{fmtMs(lab.mainThreadWorkMs)}</strong>
            </span>
          )}
          {lab.bootupTimeMs !== undefined && (
            <span>
              JS bootup <strong className="text-ink">{fmtMs(lab.bootupTimeMs)}</strong>
            </span>
          )}
          {lab.domNodes !== undefined && (
            <span>
              DOM{" "}
              <strong className={lab.domNodes > 1500 ? "text-warn" : "text-ink"}>
                {lab.domNodes.toLocaleString()}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-line bg-surface-subtle px-5 py-2">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span className="rounded-sm bg-surface-subtle px-1 py-0.5 font-mono text-[10px] tabular-nums text-ink-muted">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="p-5">
        {/* TAB 1: Long Tasks */}
        {activeTab === "long-tasks" && (
          <div>
            {hasLongTasks ? (
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line bg-surface-subtle text-[10px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-3.5 py-2 font-medium">Script / Source</th>
                      <th className="px-3.5 py-2 text-right font-medium">Start</th>
                      <th className="px-3.5 py-2 text-right font-medium">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {lab.longTasks.map((task, i) => (
                      <tr key={i}>
                        <td
                          className="max-w-md truncate px-3.5 py-2 font-mono text-[11px] text-ink"
                          title={task.url}
                        >
                          {shortenUrl(task.url)}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono text-[11px] tabular-nums text-ink-secondary">
                          {fmtMs(task.startTimeMs)}
                        </td>
                        <td
                          className={`px-3.5 py-2 text-right font-mono text-[11px] font-semibold tabular-nums ${
                            task.durationMs > 150
                              ? "text-bad"
                              : task.durationMs > 80
                                ? "text-warn"
                                : "text-ink"
                          }`}
                        >
                          {task.durationMs}ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-ink-secondary">
                No long tasks (&gt;50ms) reported in this Lighthouse trace.
              </p>
            )}
          </div>
        )}

        {/* TAB 2: Main-Thread Breakdown & Script Bootup */}
        {activeTab === "main-thread" && (
          <div className="space-y-5">
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Main-Thread Work Breakdown
                </h4>
                {lab.mainThreadBreakdown && lab.mainThreadBreakdown.length > 0 ? (
                  <div className="space-y-2.5">
                    {lab.mainThreadBreakdown.map((item) => (
                      <div key={item.group} className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="text-ink">{item.groupLabel}</span>
                          <span className="font-mono tabular-nums text-ink-secondary">
                            {fmtMs(item.durationMs)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                          <div
                            className="h-full bg-zinc-700 dark:bg-zinc-300"
                            style={{ width: `${Math.max(4, Math.round((item.durationMs / maxMtMs) * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-secondary">
                    No main-thread category breakdown returned.
                  </p>
                )}

                {lab.domMetrics && (
                  <div className="mt-4 grid grid-cols-3 divide-x divide-line rounded-md border border-line bg-surface-subtle text-xs">
                    <div className="p-2.5">
                      <div className="text-[10px] text-ink-muted">DOM Nodes</div>
                      <div
                        className={`mt-0.5 font-mono font-semibold tabular-nums ${
                          lab.domMetrics.totalNodes > 1500 ? "text-warn" : "text-ink"
                        }`}
                      >
                        {lab.domMetrics.totalNodes.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-2.5">
                      <div className="text-[10px] text-ink-muted">Max Depth</div>
                      <div
                        className={`mt-0.5 font-mono font-semibold tabular-nums ${
                          (lab.domMetrics.maxDepth ?? 0) > 32 ? "text-warn" : "text-ink"
                        }`}
                      >
                        {lab.domMetrics.maxDepth ?? "—"}
                      </div>
                    </div>
                    <div className="p-2.5">
                      <div className="text-[10px] text-ink-muted">Max Children</div>
                      <div
                        className={`mt-0.5 font-mono font-semibold tabular-nums ${
                          (lab.domMetrics.maxChildren ?? 0) > 60 ? "text-warn" : "text-ink"
                        }`}
                      >
                        {lab.domMetrics.maxChildren ?? "—"}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Heaviest Scripts (CPU Bootup Time)
                </h4>
                {lab.scriptBootupItems && lab.scriptBootupItems.length > 0 ? (
                  <div className="overflow-x-auto rounded-md border border-line">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-line bg-surface-subtle text-[10px] uppercase tracking-wider text-ink-muted">
                        <tr>
                          <th className="px-3 py-2 font-medium">Script</th>
                          <th className="px-3 py-2 text-right font-medium">Eval</th>
                          <th className="px-3 py-2 text-right font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {lab.scriptBootupItems.map((s, idx) => (
                          <tr key={idx}>
                            <td
                              className="max-w-56 truncate px-3 py-1.5 font-mono text-[11px] text-ink"
                              title={s.url}
                            >
                              {shortenUrl(s.url)}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono text-[11px] tabular-nums text-ink-secondary">
                              {s.scriptingMs}ms
                            </td>
                            <td
                              className={`px-3 py-1.5 text-right font-mono text-[11px] font-semibold tabular-nums ${
                                s.totalMs > 500 ? "text-bad" : s.totalMs > 200 ? "text-warn" : "text-ink"
                              }`}
                            >
                              {s.totalMs}ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-ink-secondary">No per-script bootup breakdown available.</p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-2.5 text-[11px] text-ink-secondary">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" />
              <span>
                <strong className="text-ink">INP Subparts Note:</strong> CrUX and PSI do not expose
                the 3 INP phases (<em>Input Delay → Processing Duration → Presentation Delay</em>).
                Use Chrome DevTools Performance traces or{" "}
                <code className="text-ink">web-vitals/attribution</code> in production to isolate
                interaction event handlers.
              </span>
            </div>
          </div>
        )}

        {/* TAB 3: Post-Hydration Third-Party Blocking */}
        {activeTab === "third-party" && (
          <div>
            {hasThirdPartyLab ? (
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line bg-surface-subtle text-[10px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-3.5 py-2 font-medium">Third-Party Entity</th>
                      <th className="px-3.5 py-2 text-right font-medium">Transfer</th>
                      <th className="px-3.5 py-2 text-right font-medium">Main-Thread</th>
                      <th className="px-3.5 py-2 text-right font-medium">Blocking (TBT)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {lab.thirdPartySummary!.map((tp, idx) => (
                      <tr key={idx}>
                        <td className="px-3.5 py-2 font-medium text-ink">{tp.entity}</td>
                        <td className="px-3.5 py-2 text-right font-mono text-[11px] tabular-nums text-ink-secondary">
                          {tp.transferKb} KB
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono text-[11px] tabular-nums text-ink-secondary">
                          {tp.mainThreadTimeMs}ms
                        </td>
                        <td
                          className={`px-3.5 py-2 text-right font-mono text-[11px] font-semibold tabular-nums ${
                            tp.blockingTimeMs > 150
                              ? "text-bad"
                              : tp.blockingTimeMs > 50
                                ? "text-warn"
                                : "text-ink"
                          }`}
                        >
                          {tp.blockingTimeMs}ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-ink-secondary">
                No post-hydration third-party blocking summary returned by Lighthouse for this run.
              </p>
            )}
          </div>
        )}

        {/* TAB 3b: Network Waterfall, Resource Breakdown, Fonts & BFCache */}
        {activeTab === "network-fonts" && (
          <div className="space-y-6">
            {/* Network KPIs */}
            <div className="grid grid-cols-2 divide-x divide-y divide-line rounded-md border border-line bg-surface-subtle text-xs sm:grid-cols-4 sm:divide-y-0">
              <div className="p-3">
                <div className="text-[10px] uppercase tracking-wider text-ink-muted">HTTP Protocol</div>
                <div className="mt-0.5 font-mono text-sm font-semibold uppercase text-ink">
                  {lab.primaryProtocol || "—"}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                  Requests / Origins
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink">
                  {lab.totalRequests !== undefined ? `${lab.totalRequests} reqs` : "—"}
                  {lab.uniqueOrigins !== undefined && (
                    <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                      ({lab.uniqueOrigins} hosts)
                    </span>
                  )}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                  Critical Chain
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink">
                  {lab.criticalChain ? fmtMs(lab.criticalChain.longestChainMs) : "—"}
                  {lab.criticalChain && (
                    <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                      depth {lab.criticalChain.chainDepth}
                    </span>
                  )}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                  BFCache Status
                </div>
                <div
                  className={`mt-0.5 font-mono text-sm font-semibold ${
                    lab.bfcacheFailureReasons && lab.bfcacheFailureReasons.length > 0
                      ? "text-warn"
                      : "text-ok"
                  }`}
                >
                  {lab.bfcacheFailureReasons && lab.bfcacheFailureReasons.length > 0
                    ? `${lab.bfcacheFailureReasons.length} blocker(s)`
                    : "Eligible"}
                </div>
              </div>
            </div>

            {/* Resource Breakdown by Type */}
            {coreResources.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Page Weight by Resource Type
                </h4>
                <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-xs bg-surface-subtle">
                  {coreResources.map((r) => (
                    <div
                      key={r.resourceType}
                      className={RESOURCE_COLORS[r.resourceType] || "bg-zinc-400"}
                      style={{
                        width: `${Math.max(2, Math.round((r.transferKb / totalCoreResourceKb) * 100))}%`,
                      }}
                      title={`${r.label}: ${r.transferKb} KB (${r.requestCount} reqs)`}
                    />
                  ))}
                </div>
                <div className="overflow-x-auto rounded-md border border-line">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line bg-surface-subtle text-[10px] uppercase tracking-wider text-ink-muted">
                      <tr>
                        <th className="px-3 py-1.5 font-medium">Resource Type</th>
                        <th className="px-3 py-1.5 text-right font-medium">Requests</th>
                        <th className="px-3 py-1.5 text-right font-medium">Transfer Size</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(lab.resourceSummary || []).map((r) => (
                        <tr key={r.resourceType}>
                          <td className="flex items-center gap-2 px-3 py-1.5 font-medium text-ink">
                            <span
                              className={`h-2 w-2 rounded-xs ${
                                RESOURCE_COLORS[r.resourceType] || "bg-zinc-400"
                              }`}
                            />
                            {r.label}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[11px] tabular-nums text-ink-secondary">
                            {r.requestCount}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[11px] font-medium tabular-nums text-ink">
                            {r.transferKb >= 1024
                              ? `${(r.transferKb / 1024).toFixed(2)} MB`
                              : `${r.transferKb} KB`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Preconnect, Font Display & BFCache Blockers */}
            <div className="grid gap-6 lg:grid-cols-3">
              <div>
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Missing Preconnect Hints
                </h4>
                {lab.preconnectOpportunities && lab.preconnectOpportunities.length > 0 ? (
                  <div className="space-y-1.5">
                    {lab.preconnectOpportunities.map((p, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-[11px]"
                      >
                        <span className="truncate font-mono text-ink" title={p.url}>
                          {p.url}
                        </span>
                        <span className="shrink-0 font-mono text-warn">~{p.wastedMs}ms</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-secondary">No missing preconnect origins flagged.</p>
                )}
              </div>

              <div>
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Font Display (FOIT / FOUT)
                </h4>
                {lab.fontDisplayIssues && lab.fontDisplayIssues.length > 0 ? (
                  <div className="space-y-1.5">
                    {lab.fontDisplayIssues.map((f, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-[11px]"
                      >
                        <span className="truncate font-mono text-ink" title={f.url}>
                          {shortenUrl(f.url)}
                        </span>
                        <span className="shrink-0 font-mono text-warn">{f.wastedMs}ms</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-secondary">
                    All detected webfonts keep text visible during load.
                  </p>
                )}
              </div>

              <div>
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  BFCache Blocker Reasons
                </h4>
                {lab.bfcacheFailureReasons && lab.bfcacheFailureReasons.length > 0 ? (
                  <div className="space-y-1.5">
                    {lab.bfcacheFailureReasons.map((b, i) => (
                      <div
                        key={i}
                        className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-[11px]"
                      >
                        <span className="font-mono text-[10px] uppercase text-warn">
                          {b.failureType}
                        </span>
                        <p className="mt-0.5 leading-snug text-ink">{b.reason}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-secondary">
                    No back/forward cache blockers reported by Lighthouse.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: CLS Culprits & Render-Blocking Resources */}
        {activeTab === "cls-blocking" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                CLS Layout Shift Culprits
              </h4>
              {lab.clsCulprits && lab.clsCulprits.length > 0 ? (
                <div className="space-y-2">
                  {lab.clsCulprits.map((c, idx) => (
                    <div
                      key={idx}
                      className="flex items-start justify-between gap-3 rounded-md border border-line bg-surface-subtle p-2.5 text-xs"
                    >
                      <code className="break-all text-[11px] text-code-fg">{c.snippet}</code>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                          c.score >= 0.1 ? "text-bad" : c.score >= 0.04 ? "text-warn" : "text-ink"
                        }`}
                      >
                        +{c.score}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-secondary">
                  No layout shift culprit elements flagged in Lighthouse lab load.
                </p>
              )}
            </div>

            <div>
              <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Render-Blocking Resources
              </h4>
              {lab.renderBlockingResources && lab.renderBlockingResources.length > 0 ? (
                <div className="overflow-x-auto rounded-md border border-line">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line bg-surface-subtle text-[10px] uppercase tracking-wider text-ink-muted">
                      <tr>
                        <th className="px-3 py-2 font-medium">Resource URL</th>
                        <th className="px-3 py-2 text-right font-medium">Size</th>
                        <th className="px-3 py-2 text-right font-medium">Savings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {lab.renderBlockingResources.map((r, idx) => (
                        <tr key={idx}>
                          <td
                            className="max-w-56 truncate px-3 py-1.5 font-mono text-[11px] text-ink"
                            title={r.url}
                          >
                            {shortenUrl(r.url)}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[11px] tabular-nums text-ink-secondary">
                            {r.totalKb !== undefined ? `${r.totalKb} KB` : "—"}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[11px] font-semibold tabular-nums text-warn">
                            {r.wastedMs}ms
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-ink-secondary">
                  No render-blocking resources flagged by Lighthouse.
                </p>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: Unused JS/CSS Coverage, Image Opportunities & Cache TTL */}
        {activeTab === "bundle-images" && (
          <div className="space-y-6">
            {/* Duplicated JS, Legacy JS, Compression & Minification Strip */}
            {(lab.duplicatedJsKb || lab.legacyJsKb || lab.uncompressedKb || lab.unminifiedKb) && (
              <div className="grid grid-cols-2 divide-x divide-y divide-line rounded-md border border-line bg-surface-subtle text-xs sm:grid-cols-4 sm:divide-y-0">
                <div className="p-3">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Duplicated JS
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                      (lab.duplicatedJsKb ?? 0) >= 20 ? "text-warn" : "text-ink"
                    }`}
                  >
                    {lab.duplicatedJsKb ? `${lab.duplicatedJsKb} KB` : "0 KB"}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Legacy Polyfills
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                      (lab.legacyJsKb ?? 0) >= 20 ? "text-warn" : "text-ink"
                    }`}
                  >
                    {lab.legacyJsKb ? `${lab.legacyJsKb} KB` : "0 KB"}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Uncompressed Text
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                      (lab.uncompressedKb ?? 0) >= 20 ? "text-bad" : "text-ink"
                    }`}
                  >
                    {lab.uncompressedKb ? `${lab.uncompressedKb} KB` : "0 KB"}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Unminified JS/CSS
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                      (lab.unminifiedKb ?? 0) >= 20 ? "text-warn" : "text-ink"
                    }`}
                  >
                    {lab.unminifiedKb ? `${lab.unminifiedKb} KB` : "0 KB"}
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Top Unused JavaScript Bundles
                  </h4>
                  {lab.unusedJsItems && lab.unusedJsItems.length > 0 ? (
                    <div className="overflow-x-auto rounded-md border border-line">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-line bg-surface-subtle text-[10px] uppercase tracking-wider text-ink-muted">
                          <tr>
                            <th className="px-3 py-1.5 font-medium">Chunk / Script</th>
                            <th className="px-3 py-1.5 text-right font-medium">Unused</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {lab.unusedJsItems.map((u, idx) => (
                            <tr key={idx}>
                              <td
                                className="max-w-56 truncate px-3 py-1.5 font-mono text-[11px] text-ink"
                                title={u.url}
                              >
                                {shortenUrl(u.url)}
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono text-[11px] tabular-nums text-warn">
                                {u.wastedKb} KB
                                {u.wastedPercent !== undefined ? ` (${u.wastedPercent}%)` : ""}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-ink-secondary">No large unused JS bundles flagged.</p>
                  )}
                </div>

                {lab.bundleIssues && lab.bundleIssues.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Duplicated, Legacy &amp; Compression Findings
                    </h4>
                    <div className="space-y-1.5">
                      {lab.bundleIssues.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 rounded-sm border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-secondary">
                              {item.type}
                            </span>
                            <span className="truncate font-mono text-ink" title={item.url}>
                              {shortenUrl(item.url)}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono tabular-nums text-warn">
                            -{item.wastedKb} KB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {lab.unusedCssItems && lab.unusedCssItems.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Unused CSS Stylesheets
                    </h4>
                    <div className="space-y-1.5">
                      {lab.unusedCssItems.map((c, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-[11px]"
                        >
                          <span className="truncate font-mono text-ink" title={c.url}>
                            {shortenUrl(c.url)}
                          </span>
                          <span className="shrink-0 font-mono tabular-nums text-ink-secondary">
                            {c.wastedKb} / {c.totalKb} KB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Image Delivery Opportunities
                  </h4>
                  {lab.imageOpportunities && lab.imageOpportunities.length > 0 ? (
                    <div className="divide-y divide-line rounded-md border border-line">
                      {lab.imageOpportunities.map((op) => (
                        <div
                          key={op.auditId}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-medium text-ink">{op.label}</div>
                            <div className="text-[11px] text-ink-muted">
                              {op.itemCount} image{op.itemCount > 1 ? "s" : ""}
                            </div>
                          </div>
                          <div className="text-right font-mono text-[11px] tabular-nums">
                            <div className="font-semibold text-warn">-{op.wastedKb} KB</div>
                            {op.wastedMs ? (
                              <div className="text-ink-muted">~{op.wastedMs}ms</div>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-ink-secondary">
                      No significant image compression or sizing savings flagged.
                    </p>
                  )}
                </div>

                {lab.cacheTtlIssueCount !== undefined && lab.cacheTtlIssueCount > 0 && (
                  <div className="rounded-md border border-line bg-surface-subtle p-3.5 text-xs">
                    <div className="font-medium text-ink">Static Asset Cache TTL</div>
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      {lab.cacheTtlIssueCount} asset{lab.cacheTtlIssueCount > 1 ? "s" : ""} served
                      without efficient long-term cache headers
                      {lab.cacheTtlWastedKb
                        ? ` (~${lab.cacheTtlWastedKb} KB repeat-visit transfer)`
                        : ""}
                      .
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Visual Network Waterfall Timeline                                       */
/* -------------------------------------------------------------------------- */

const WATERFALL_TYPE_META: Record<string, { short: string; bar: string }> = {
  Document: { short: "DOC", bar: "bg-zinc-700 dark:bg-zinc-300" },
  Script: { short: "JS", bar: "bg-amber-500" },
  Stylesheet: { short: "CSS", bar: "bg-emerald-600 dark:bg-emerald-400" },
  Image: { short: "IMG", bar: "bg-blue-600 dark:bg-blue-400" },
  Font: { short: "FONT", bar: "bg-purple-600 dark:bg-purple-400" },
  Fetch: { short: "API", bar: "bg-cyan-600 dark:bg-cyan-400" },
  XHR: { short: "XHR", bar: "bg-cyan-600 dark:bg-cyan-400" },
  Media: { short: "MEDIA", bar: "bg-rose-600 dark:bg-rose-400" },
};

export function NetworkWaterfallPanel({ audit }: { audit: AuditResult }) {
  const requests = audit.lab.networkWaterfall || [];
  const [filter, setFilter] = useState<
    "all" | "Script" | "Stylesheet" | "Image" | "Font" | "third-party"
  >("all");
  const [showAll, setShowAll] = useState(false);

  if (requests.length === 0) return null;

  const filtered = requests.filter((req) => {
    if (filter === "all") return true;
    if (filter === "third-party") return req.isThirdParty;
    return req.resourceType === filter;
  });

  const visible = showAll ? filtered : filtered.slice(0, 20);
  const maxEndMs = Math.max(
    500,
    audit.lab.lcpMs ?? 0,
    ...requests.map((r) => r.endMs),
  );

  const fcpPct =
    audit.lab.fcpMs !== undefined
      ? Math.min(100, Math.max(0, (audit.lab.fcpMs / maxEndMs) * 100))
      : null;
  const lcpPct =
    audit.lab.lcpMs !== undefined
      ? Math.min(100, Math.max(0, (audit.lab.lcpMs / maxEndMs) * 100))
      : null;

  const filterButtons: Array<{
    id: typeof filter;
    label: string;
    count: number;
  }> = [
    { id: "all", label: "All", count: requests.length },
    { id: "Script", label: "JS", count: requests.filter((r) => r.resourceType === "Script").length },
    {
      id: "Stylesheet",
      label: "CSS",
      count: requests.filter((r) => r.resourceType === "Stylesheet").length,
    },
    { id: "Image", label: "Images", count: requests.filter((r) => r.resourceType === "Image").length },
    { id: "Font", label: "Fonts", count: requests.filter((r) => r.resourceType === "Font").length },
    {
      id: "third-party",
      label: "3P Only",
      count: requests.filter((r) => r.isThirdParty).length,
    },
  ];

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-ink">
            Network Waterfall
            <span className="ml-2 font-mono text-xs font-normal tabular-nums text-ink-muted">
              {audit.lab.totalRequests ?? requests.length} requests ·{" "}
              {audit.lab.uniqueOrigins ?? "—"} hosts
            </span>
          </h3>
          <p className="mt-0.5 text-[11px] text-ink-secondary">
            Chronological Lighthouse request timeline
            {audit.lab.primaryProtocol ? ` · ${audit.lab.primaryProtocol.toUpperCase()}` : ""}
            {audit.lab.criticalChain
              ? ` · Critical chain: ${fmtMs(audit.lab.criticalChain.longestChainMs)} (depth ${audit.lab.criticalChain.chainDepth})`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-ink-muted">
          {audit.lab.fcpMs !== undefined && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-0.5 bg-emerald-500" />
              FCP {fmtMs(audit.lab.fcpMs)}
            </span>
          )}
          {audit.lab.lcpMs !== undefined && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-0.5 bg-rose-500" />
              LCP {fmtMs(audit.lab.lcpMs)}
            </span>
          )}
          <span>Window {fmtMs(maxEndMs)}</span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-5 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => {
                setFilter(btn.id);
                setShowAll(false);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                filter === btn.id
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <span>{btn.label}</span>
              <span className="font-mono text-[10px] tabular-nums text-ink-muted">{btn.count}</span>
            </button>
          ))}
        </div>

        <span className="font-mono text-[10px] text-ink-muted">
          Showing {visible.length} of {filtered.length}
        </span>
      </div>

      {/* Waterfall Rows */}
      <div className="overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-[minmax(200px,1.5fr)_52px_62px_minmax(220px,2fr)_56px] items-center gap-3 border-b border-line bg-surface-subtle px-5 py-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
            <span>Resource</span>
            <span>Type</span>
            <span className="text-right">Size</span>
            <div className="flex justify-between font-mono">
              <span>0ms</span>
              <span>{fmtMs(Math.round(maxEndMs / 2))}</span>
              <span>{fmtMs(maxEndMs)}</span>
            </div>
            <span className="text-right">Time</span>
          </div>

          <div className="divide-y divide-line">
            {visible.map((req, idx) => {
              const meta = WATERFALL_TYPE_META[req.resourceType] || {
                short: req.resourceType.slice(0, 4).toUpperCase(),
                bar: "bg-zinc-400 dark:bg-zinc-500",
              };
              const leftPct = Math.min(99, (req.startMs / maxEndMs) * 100);
              const widthPct = Math.max(1, Math.min(100 - leftPct, (req.durationMs / maxEndMs) * 100));

              return (
                <div
                  key={`${req.url}-${idx}`}
                  className="grid grid-cols-[minmax(200px,1.5fr)_52px_62px_minmax(220px,2fr)_56px] items-center gap-3 px-5 py-1.5 text-[11px] hover:bg-surface-hover"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="truncate font-mono text-ink"
                      title={`${req.url} (${req.protocol.toUpperCase()} · HTTP ${req.statusCode} · Priority ${req.priority})`}
                    >
                      {shortenUrl(req.url)}
                    </span>
                    {req.isThirdParty && (
                      <span className="shrink-0 rounded-xs border border-line bg-surface-subtle px-1 font-mono text-[9px] text-ink-muted">
                        3P
                      </span>
                    )}
                    {req.isLinkPreload && (
                      <span className="shrink-0 rounded-xs border border-info-border bg-info-bg px-1 font-mono text-[9px] text-info">
                        preload
                      </span>
                    )}
                  </div>

                  <span className="font-mono text-[10px] text-ink-secondary">{meta.short}</span>

                  <span className="text-right font-mono text-[10px] tabular-nums text-ink-secondary">
                    {req.transferKb > 0 ? `${req.transferKb} KB` : "—"}
                  </span>

                  <div className="relative h-4 w-full rounded-xs bg-surface-subtle">
                    {fcpPct !== null && (
                      <div
                        className="pointer-events-none absolute inset-y-0 w-px bg-emerald-500/60"
                        style={{ left: `${fcpPct}%` }}
                      />
                    )}
                    {lcpPct !== null && (
                      <div
                        className="pointer-events-none absolute inset-y-0 w-px bg-rose-500/60"
                        style={{ left: `${lcpPct}%` }}
                      />
                    )}
                    <div
                      className={`absolute top-1 h-2 rounded-xs ${meta.bar}`}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                      }}
                      title={`Start: ${req.startMs}ms → End: ${req.endMs}ms (${req.durationMs}ms)`}
                    />
                  </div>

                  <span
                    className={`text-right font-mono text-[10px] tabular-nums ${
                      req.durationMs > 500
                        ? "font-semibold text-warn"
                        : "text-ink-secondary"
                    }`}
                  >
                    {fmtMs(req.durationMs)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {filtered.length > 20 && (
        <div className="border-t border-line bg-surface-subtle px-5 py-2 text-center">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            {showAll
              ? "Show fewer requests"
              : `Show all ${filtered.length} requests`}
          </button>
        </div>
      )}
    </section>
  );
}
