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

export interface CruxHistoryPoint {
  endDate: string;
  lcpMs?: number;
  inpMs?: number;
  cls?: number;
  ttfbMs?: number;
  fcpMs?: number;
}

export interface CruxHistoryData {
  available: boolean;
  source: "crux-history-url" | "crux-history-origin" | "none";
  points: CruxHistoryPoint[];
  deltas?: {
    lcpMs?: number;
    inpMs?: number;
    cls?: number;
    ttfbMs?: number;
  };
}

export interface NavigationTypesBreakdown {
  navigate: number;
  navigateCache: number;
  reload: number;
  restore: number;
  backForward: number;
  backForwardCache: number;
  prerender: number;
}

export interface AlternateFormFactorField {
  formFactor: Strategy;
  available: boolean;
  source: "crux-url" | "crux-origin" | "psi-url" | "psi-origin" | "none";
  overallPass: boolean | null;
  lcpMs?: number;
  inpMs?: number;
  cls?: number;
  ttfbMs?: number;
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
  rtt?: FieldMetric; // ms
  navigationTypes?: NavigationTypesBreakdown;
  lcpResourceType?: {
    imagePct: number;
    textPct: number;
  };
  fieldLcpSubparts?: {
    ttfbMs: number;
    resourceLoadDelayMs: number;
    resourceLoadDurationMs: number;
    elementRenderDelayMs: number;
  };
  history?: CruxHistoryData;
  alternateFormFactor?: AlternateFormFactorField;
  note?: string;
}

export interface LcpSubparts {
  available: boolean;
  source: "crux-field" | "lighthouse" | "estimated";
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

export interface ThirdPartyLabSummaryItem {
  entity: string;
  transferKb: number;
  blockingTimeMs: number;
  mainThreadTimeMs: number;
}

export interface MainThreadBreakdownItem {
  group: string;
  groupLabel: string;
  durationMs: number;
}

export interface ScriptBootupItem {
  url: string;
  totalMs: number;
  scriptingMs: number;
  scriptParseCompileMs: number;
}

export interface ClsCulpritItem {
  snippet: string;
  selector?: string;
  score: number;
}

export interface RenderBlockingItem {
  url: string;
  wastedMs: number;
  totalKb?: number;
}

export interface UnusedAssetItem {
  url: string;
  wastedKb: number;
  totalKb: number;
  wastedPercent?: number;
}

export interface ImageOpportunityItem {
  auditId: string;
  label: string;
  wastedKb: number;
  wastedMs?: number;
  itemCount: number;
}

export interface ResourceSummaryItem {
  resourceType: string;
  label: string;
  requestCount: number;
  transferKb: number;
}

export interface CriticalChainSummary {
  longestChainMs: number;
  longestChainKb: number;
  chainDepth: number;
  leafUrl?: string;
}

export interface PreconnectOpportunity {
  url: string;
  wastedMs: number;
}

export interface FontDisplayIssue {
  url: string;
  wastedMs: number;
}

export interface BfcacheFailureReason {
  reason: string;
  failureType: string;
}

export interface BundleIssueItem {
  url: string;
  wastedKb: number;
  type: "duplicated" | "legacy" | "uncompressed" | "unminified";
}

export interface DomTreeMetrics {
  totalNodes: number;
  maxDepth?: number;
  maxChildren?: number;
}

export interface NetworkWaterfallItem {
  url: string;
  resourceType: string;
  protocol: string;
  statusCode: number;
  priority: string;
  transferKb: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  entity?: string;
  isThirdParty: boolean;
  isLinkPreload?: boolean;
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
  domMetrics?: DomTreeMetrics;
  longTasks: LongTaskItem[];
  lcpSubparts?: LcpSubparts;
  thirdPartySummary?: ThirdPartyLabSummaryItem[];
  mainThreadBreakdown?: MainThreadBreakdownItem[];
  scriptBootupItems?: ScriptBootupItem[];
  clsCulprits?: ClsCulpritItem[];
  renderBlockingResources?: RenderBlockingItem[];
  unusedJsItems?: UnusedAssetItem[];
  unusedCssItems?: UnusedAssetItem[];
  imageOpportunities?: ImageOpportunityItem[];
  cacheTtlIssueCount?: number;
  cacheTtlWastedKb?: number;
  resourceSummary?: ResourceSummaryItem[];
  networkWaterfall?: NetworkWaterfallItem[];
  totalRequests?: number;
  uniqueOrigins?: number;
  primaryProtocol?: string;
  criticalChain?: CriticalChainSummary;
  preconnectOpportunities?: PreconnectOpportunity[];
  fontDisplayIssues?: FontDisplayIssue[];
  bfcacheFailureReasons?: BfcacheFailureReason[];
  duplicatedJsKb?: number;
  legacyJsKb?: number;
  uncompressedKb?: number;
  unminifiedKb?: number;
  bundleIssues?: BundleIssueItem[];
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
    xNextjsStaleTime?: string | null;
    xMatchedPath?: string | null;
    hasSetCookie?: boolean;
    age: string | null;
    vary: string | null;
    isCacheHit: boolean | null;
    isDynamicBypass: boolean;
  };
  payloads: {
    nextDataKb: number;
    rscFlightKb: number;
    rscChunkCount: number;
    rscToHtmlRatio?: number;
    inlineScriptKb: number;
    sampledNextJsChunksKb: number;
    nextJsChunkCount: number;
  };
  renderingSignals?: {
    hasSuspenseStreaming: boolean;
    suspenseBoundaryCount: number;
    hasPprSignals: boolean;
    nextJsVersionHint?: string | null;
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

export interface BottleneckTriage {
  primaryOwner: "backend" | "frontend" | "both" | "healthy";
  headline: string;
  summary: string;
  backendScore: number;
  frontendScore: number;
  backendSignals: string[];
  frontendSignals: string[];
}

export interface FieldLabDiscrepancy {
  metric: "LCP" | "INP / TBT" | "CLS" | "TTFB" | "Scope";
  severity: "warn" | "info";
  fieldDisplay: string;
  labDisplay: string;
  reason: string;
}

export interface ChecklistStage {
  id: "field" | "lab" | "network" | "bundle" | "render" | "server" | "data";
  label: string;
  status: "pass" | "warn" | "fail" | "manual";
  summary: string;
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
  triage?: BottleneckTriage;
  discrepancies?: FieldLabDiscrepancy[];
  checklist?: ChecklistStage[];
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
  baselineAuditedAt?: string;
  baselineAudit?: AuditResult;
  latestAudit?: AuditResult;
}
