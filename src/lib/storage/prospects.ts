import { promises as fs } from "fs";
import path from "path";
import type { AuditResult, ProspectRecord } from "@/lib/audit/types";

export function isReadOnlyServerlessEnv(): boolean {
  return process.env.VERCEL === "1" || process.env.AWS_LAMBDA_FUNCTION_NAME !== undefined;
}

function getProspectsFilePath(): string {
  const dir = path.join(process.cwd(), "data");
  return path.join(dir, "prospects.json");
}

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(path.dirname(getProspectsFilePath()), { recursive: true });
}

export async function readProspects(): Promise<ProspectRecord[]> {
  if (isReadOnlyServerlessEnv()) return [];
  try {
    const raw = await fs.readFile(getProspectsFilePath(), "utf8");
    const parsed = JSON.parse(raw) as ProspectRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function writeProspects(prospects: ProspectRecord[]): Promise<boolean> {
  if (isReadOnlyServerlessEnv()) return false;
  try {
    await ensureDataDir();
    await fs.writeFile(getProspectsFilePath(), JSON.stringify(prospects, null, 2), "utf8");
    return true;
  } catch {
    return false;
  }
}

export function prospectFromAudit(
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

export async function upsertProspect(record: ProspectRecord): Promise<ProspectRecord[]> {
  const current = await readProspects();
  const idx = current.findIndex((p) => p.origin === record.origin || p.id === record.id);
  if (idx >= 0) {
    current[idx] = { ...current[idx], ...record };
  } else {
    current.unshift(record);
  }
  await writeProspects(current);
  return current;
}

export async function deleteProspect(id: string): Promise<ProspectRecord[]> {
  const current = await readProspects();
  const next = current.filter((p) => p.id !== id && p.origin !== id);
  await writeProspects(next);
  return next;
}
