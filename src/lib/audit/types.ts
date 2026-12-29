export type Strategy = "mobile" | "desktop";

export type MetricRating = "good" | "needs-improvement" | "poor" | "unknown";

export interface Distribution {
  good: number;
  needsImprovement: number;
  poor: number;
}

export interface FieldMetric {
  p75: number;
  rating: MetricRating;
  distribution?: Distribution;
}

export interface FieldData {
  available: boolean;
  source: "crux-url" | "crux-origin" | "psi-url" | "psi-origin" | "none";
  formFactor: Strategy;
  overallPass: boolean | null;
  collectionPeriod?: {
    firstDate: string;
    lastDate: string;
  };
  lcp?: FieldMetric; // ms
  inp?: FieldMetric; // ms
  cls?: FieldMetric; // unitless
  ttfb?: FieldMetric; // ms
  fcp?: FieldMetric; // ms
  note?: string;
}

export interface LcpSubparts {
  available: boolean;
  source: "lighthouse" | "estimated";
  totalMs: number;
  ttfbMs: number;
  resourceLoadDelayMs: number;
  resourceLoadDurationMs: number;
  elementRenderDelayMs: number;
  dominantPart: "ttfb" | "resource-load-delay" | "resource-load-duration" | "element-render-delay";
  lcpElementSnippet?: string;
  lcpResourceUrl?: string;
}

export interface LongTaskItem {
  url: string;
  durationMs: number;
  startTimeMs: number;
}

export interface LabData {
  available: boolean;
  source: "pagespeed-insights" | "none";
  performanceScore?: number; // 0-100
  lcpMs?: number;
  tbtMs?: number; // Lab proxy for INP
  cls?: number;
  fcpMs?: number;
  siMs?: number;
  ttfbMs?: number;
  totalByteWeightKb?: number;
  totalJsKb?: number;
  unusedJsKb?: number;
  unusedCssKb?: number;
  mainThreadWorkMs?: number;
  bootupTimeMs?: number;
  domNodes?: number;
  longTasks: LongTaskItem[];
  lcpSubparts?: LcpSubparts;
  note?: string;
}

export interface ThirdPartyMatch {
  name: string;
  category: "Tag Manager" | "Analytics" | "Chat / Support" | "Marketing / Ads" | "A/B Testing" | "Monitoring" | "Payments" | "Fonts / CDN";
  inpRisk: "high" | "medium" | "low";
  scriptUrl: string;
  blocking: boolean;
}

export interface ImageAuditSummary {
  totalImages: number;
  usesNextImageCount: number;
  missingDimensionsCount: number;
  lazyLoadedHeroCandidates: number;
  hasFetchPriorityHigh: boolean;
  hasImagePreload: boolean;
  heroCandidates: Array<{
    src: string;
    loading?: string;
    fetchPriority?: string;
    hasDimensions: boolean;
    usesNextImage: boolean;
  }>;
}

export interface FontAuditSummary {
  usesNextFont: boolean;
  externalGoogleFontsLinks: number;
  preloadedFonts: number;
  fontHosts: string[];
}

export interface NextjsInspection {
  reachable: boolean;
  finalUrl: string;
  statusCode: number;
  redirectCount: number;
  measuredTtfbMs: number;
  htmlSizeKb: number;
  contentEncoding: string | null;
  serverHeader: string | null;
  isNextJs: boolean;
  confidence: "confirmed" | "likely" | "not-detected";
  routerType: "app-router" | "pages-router" | "hybrid" | "unknown";
  detectedSignals: string[];
  buildId: string | null;
  hostingPlatform: "Vercel" | "Cloudflare" | "AWS / CloudFront" | "Netlify" | "Self-Hosted / Other";
  cacheHeaders: {
    cacheControl: string | null;
    xVercelCache: string | null;
    xNextjsCache: string | null;
    xNextjsPrerender: string | null;
    age: string | null;
    vary: string | null;
    isCacheHit: boolean | null;
    isDynamicBypass: boolean;
  };
  payloads: {
    nextDataKb: number;
    rscFlightKb: number;
    rscChunkCount: number;
    inlineScriptKb: number;
    sampledNextJsChunksKb: number;
    nextJsChunkCount: number;
  };
  scripts: {
    total: number;
    renderBlockingHead: number;
    asyncOrDefer: number;
    moduleScripts: number;
    thirdPartyCount: number;
    thirdParties: ThirdPartyMatch[];
  };
  stylesheets: {
    total: number;
    renderBlockingHead: number;
    externalHosts: string[];
  };
  images: ImageAuditSummary;
  fonts: FontAuditSummary;
  error?: string;
}

export type FindingCategory =
  | "LCP"
  | "INP"
  | "CLS"
  | "Caching / Next.js"
  | "Hydration / Payload"
  | "Third-Party"
  | "Images & Fonts";

export interface Finding {
  id: string;
  title: string;
  category: FindingCategory;
  severity: "critical" | "high" | "medium";
  impact: number; // 1-10
  confidence: number; // 1-10
  effort: number; // 1-10 (lower is easier)
  priorityScore: number; // (impact * confidence) / effort
  symptom: string;
  evidence: string[];
  rootCause: string;
  nextJsFix: string;
  codeHint?: string;
  estimatedHours: string;
  expectedGain: string;
}

export interface AuditResult {
  id: string;
  url: string;
  normalizedUrl: string;
  origin: string;
  strategy: Strategy;
  auditedAt: string;
  field: FieldData;
  lab: LabData;
  nextjs: NextjsInspection;
  lcpSubparts: LcpSubparts;
  findings: Finding[];
  top3Findings: Finding[];
  healthScore: number; // 0-100 composite consulting urgency score (higher = healthier)
  opportunityGrade: "A (Prime Lead)" | "B (Strong Lead)" | "C (Moderate)" | "D (Healthy / Low Urgency)";
  apiStatus: {
    usedApiKey: boolean;
    psiStatus: "ok" | "rate-limited" | "error" | "skipped";
    cruxStatus: "ok" | "no-data" | "skipped" | "error";
    warnings: string[];
  };
}

export type OutreachStatus =
  | "New"
  | "Profiled"
  | "Teardown Sent"
  | "Follow-up #1"
  | "Follow-up #2"
  | "Replied"
  | "Call Booked"
  | "Client";

export interface ProspectRecord {
  id: string;
  origin: string;
  url: string;
  companyName: string;
  vertical: string;
  estMonthlyRevenueUsd: number;
  outreachStatus: OutreachStatus;
  contactName: string;
  contactRole: string;
  notes: string;
  lastAuditedAt: string;
  isNextJs: boolean;
  routerType: NextjsInspection["routerType"];
  p75LcpMs: number | null;
  p75InpMs: number | null;
  p75Cls: number | null;
  labScore: number | null;
  measuredTtfbMs: number;
  cwvPass: boolean | null;
  opportunityGrade: AuditResult["opportunityGrade"];
  topBottleneck: string;
  latestAudit?: AuditResult;
}

export interface RoiInputs {
  companyName: string;
  url: string;
  monthlyRevenueUsd: number;
  monthlySessions: number;
  conversionRatePct: number;
  currentLcpMs: number;
  currentInpMs: number;
  conservativeLiftPct: number; // e.g., 3% relative conversion lift
  tier: "tier0" | "tier1" | "tier2" | "tier3";
}

export interface ProposalOption {
  code: "A" | "B" | "C";
  name: string;
  recommended: boolean;
  scope: string[];
  priceLabel: string;
  numericFeeUsd: number;
  retainerMonthlyUsd?: number;
  timeline: string;
}

export interface RoiProposalOutput {
  projectedConversionRatePct: number;
  incrementalMonthlyRevenueUsd: number;
  incrementalAnnualRevenueUsd: number;
  recommendedFeeUsd: number;
  feeAsPctOfYearOneValue: number;
  inSweetSpot: boolean; // 3-10%
  options: ProposalOption[];
  proposalMarkdown: string;
}
