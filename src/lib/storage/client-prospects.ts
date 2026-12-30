"use client";

import type { AuditResult, ProspectRecord } from "@/lib/audit/types";

const STORAGE_KEY = "nextperf_prospects_v1";

export function buildProspectFromAudit(
  audit: AuditResult,
  existing?: Partial<ProspectRecord>,
): ProspectRecord {
  const host = new URL(audit.normalizedUrl).hostname.replace(/^www\./, "");
  const defaultCompany = host
    .split(".")[0]
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return {
    id: existing?.id || audit.origin,
    origin: audit.origin,
    url: audit.normalizedUrl,
    companyName: existing?.companyName || defaultCompany,
    vertical: existing?.vertical || "SaaS / Commerce",
    estMonthlyRevenueUsd: existing?.estMonthlyRevenueUsd ?? 500000,
    outreachStatus: existing?.outreachStatus || "Profiled",
    contactName: existing?.contactName || "",
    contactRole: existing?.contactRole || "VP of Engineering",
    notes: existing?.notes || "",
    lastAuditedAt: audit.auditedAt,
    isNextJs: audit.nextjs.isNextJs,
    routerType: audit.nextjs.routerType,
    p75LcpMs: audit.field.lcp?.p75 ?? audit.lab.lcpMs ?? null,
    p75InpMs: audit.field.inp?.p75 ?? audit.lab.tbtMs ?? null,
    p75Cls: audit.field.cls?.p75 ?? audit.lab.cls ?? null,
    labScore: audit.lab.performanceScore ?? null,
    measuredTtfbMs: audit.nextjs.measuredTtfbMs,
    cwvPass: audit.field.overallPass,
    opportunityGrade: audit.opportunityGrade,
    topBottleneck: audit.top3Findings[0]?.title || "No critical bottleneck detected",
    baselineAuditedAt: existing?.baselineAuditedAt || existing?.latestAudit?.auditedAt || audit.auditedAt,
    baselineAudit: existing?.baselineAudit || existing?.latestAudit || audit,
    latestAudit: audit,
  };
}

export function loadLocalProspects(): ProspectRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ProspectRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalProspects(prospects: ProspectRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prospects));
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeProspectLists(
  primary: ProspectRecord[],
  secondary: ProspectRecord[],
): ProspectRecord[] {
  const byOrigin = new Map<string, ProspectRecord>();
  for (const item of secondary) {
    byOrigin.set(item.origin || item.id, item);
  }
  for (const item of primary) {
    const key = item.origin || item.id;
    const prev = byOrigin.get(key);
    if (!prev || new Date(item.lastAuditedAt).getTime() >= new Date(prev.lastAuditedAt).getTime()) {
      byOrigin.set(key, item);
    }
  }
  return Array.from(byOrigin.values()).sort(
    (a, b) => new Date(b.lastAuditedAt).getTime() - new Date(a.lastAuditedAt).getTime(),
  );
}

export function upsertLocalProspectFromAudit(audit: AuditResult): ProspectRecord[] {
  const current = loadLocalProspects();
  const idx = current.findIndex((p) => p.origin === audit.origin || p.id === audit.origin);
  const existing = idx >= 0 ? current[idx] : undefined;
  const record = buildProspectFromAudit(audit, existing);
  const next = idx >= 0
    ? current.map((p, i) => (i === idx ? { ...p, ...record } : p))
    : [record, ...current];
  saveLocalProspects(next);
  return next;
}

export function updateLocalProspect(
  id: string,
  updates: Partial<ProspectRecord>,
): ProspectRecord[] {
  const current = loadLocalProspects();
  const next = current.map((p) =>
    p.id === id || p.origin === id ? { ...p, ...updates } : p,
  );
  saveLocalProspects(next);
  return next;
}

export function deleteLocalProspect(id: string): ProspectRecord[] {
  const current = loadLocalProspects();
  const next = current.filter((p) => p.id !== id && p.origin !== id);
  saveLocalProspects(next);
  return next;
}

export function setLocalProspectBaseline(audit: AuditResult): ProspectRecord[] {
  const current = loadLocalProspects();
  const idx = current.findIndex((p) => p.origin === audit.origin || p.id === audit.origin);
  if (idx >= 0) {
    const next = current.map((p, i) =>
      i === idx
        ? {
            ...p,
            baselineAudit: audit,
            baselineAuditedAt: audit.auditedAt,
          }
        : p,
    );
    saveLocalProspects(next);
    return next;
  }
  const record = buildProspectFromAudit(audit);
  const next = [record, ...current];
  saveLocalProspects(next);
  return next;
}
