import { randomUUID } from "crypto";
import { buildLcpSubparts, computeHealthAndGrade, synthesizeFindings } from "./diagnostics";
import { fetchCruxRecord, fetchPageSpeedInsights } from "./google-apis";
import { inspectNextJsSite, normalizeUrl } from "./nextjs-inspector";
import type { AuditResult, FieldData, Strategy } from "./types";

export interface RunAuditOptions {
  url: string;
  strategy?: Strategy;
  psiApiKey?: string;
  cruxApiKey?: string;
  skipPsi?: boolean;
}

export async function runFullAudit(options: RunAuditOptions): Promise<AuditResult> {
  const strategy: Strategy = options.strategy ?? "mobile";
  const { normalizedUrl, origin } = normalizeUrl(options.url);

  const effectivePsiKey = options.psiApiKey?.trim() || process.env.GOOGLE_PSI_API_KEY?.trim() || undefined;
  const effectiveCruxKey =
    options.cruxApiKey?.trim() ||
    options.psiApiKey?.trim() ||
    process.env.GOOGLE_CRUX_API_KEY?.trim() ||
    process.env.GOOGLE_PSI_API_KEY?.trim() ||
    undefined;

  const warnings: string[] = [];

  // Run Live Next.js Inspection, CrUX API, and PSI API in parallel
  const [nextjs, cruxRes, psiRes] = await Promise.all([
    inspectNextJsSite(normalizedUrl),
    fetchCruxRecord(normalizedUrl, origin, strategy, effectiveCruxKey),
    options.skipPsi
      ? Promise.resolve({
          field: null,
          lab: {
            available: false,
            source: "none" as const,
            longTasks: [],
            note: "Skipped PSI (fast live inspection mode).",
          },
          status: "skipped" as const,
          warning: undefined,
        })
      : fetchPageSpeedInsights(normalizedUrl, strategy, effectivePsiKey),
  ]);

  if (!nextjs.reachable && nextjs.error) {
    warnings.push(`Direct HTTP inspection warning: ${nextjs.error}`);
  }
  if (psiRes.warning) {
    warnings.push(psiRes.warning);
  }

  const emptyField: FieldData = {
    available: false,
    source: "none",
    formFactor: strategy,
    overallPass: null,
    note: effectiveCruxKey
      ? "No CrUX field data found for this URL or origin (site may be below Chrome UX Report traffic threshold)."
      : "No CrUX field data returned. Add a free Google API key in Settings to query the CrUX API directly.",
  };

  const field: FieldData = cruxRes.field || psiRes.field || emptyField;
  const lab = psiRes.lab;

  const lcpSubparts = buildLcpSubparts(field, lab, nextjs);
  const findings = synthesizeFindings(field, lab, nextjs, lcpSubparts);
  const top3Findings = findings.slice(0, 3);
  const { healthScore, opportunityGrade } = computeHealthAndGrade(field, lab, nextjs, findings);

  return {
    id: randomUUID(),
    url: options.url,
    normalizedUrl: nextjs.reachable ? nextjs.finalUrl : normalizedUrl,
    origin,
    strategy,
    auditedAt: new Date().toISOString(),
    field,
    lab,
    nextjs,
    lcpSubparts,
    findings,
    top3Findings,
    healthScore,
    opportunityGrade,
    apiStatus: {
      usedApiKey: Boolean(effectivePsiKey || effectiveCruxKey),
      psiStatus: psiRes.status,
      cruxStatus: cruxRes.status,
      warnings,
    },
  };
}
