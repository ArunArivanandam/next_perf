import type {
  BfcacheFailureReason,
  BundleIssueItem,
  ClsCulpritItem,
  CriticalChainSummary,
  CruxHistoryData,
  CruxHistoryPoint,
  Distribution,
  DomTreeMetrics,
  FieldData,
  FieldMetric,
  FontDisplayIssue,
  ImageOpportunityItem,
  LabData,
  LcpSubparts,
  LongTaskItem,
  MainThreadBreakdownItem,
  MetricRating,
  NavigationTypesBreakdown,
  NetworkWaterfallItem,
  PreconnectOpportunity,
  RenderBlockingItem,
  ResourceSummaryItem,
  ScriptBootupItem,
  Strategy,
  ThirdPartyLabSummaryItem,
  UnusedAssetItem,
} from "./types";

export function rateMetric(
  metric: "lcp" | "inp" | "cls" | "ttfb" | "fcp" | "rtt",
  value: number,
): MetricRating {
  switch (metric) {
    case "lcp":
      if (value <= 2500) return "good";
      if (value <= 4000) return "needs-improvement";
      return "poor";
    case "inp":
      if (value <= 200) return "good";
      if (value <= 500) return "needs-improvement";
      return "poor";
    case "cls":
      if (value <= 0.1) return "good";
      if (value <= 0.25) return "needs-improvement";
      return "poor";
    case "ttfb":
      if (value <= 800) return "good";
      if (value <= 1800) return "needs-improvement";
      return "poor";
    case "fcp":
      if (value <= 1800) return "good";
      if (value <= 3000) return "needs-improvement";
      return "poor";
    case "rtt":
      if (value <= 75) return "good";
      if (value <= 275) return "needs-improvement";
      return "poor";
  }
}

function parseDistribution(
  distributions?: Array<{ proportion?: number }>,
): Distribution | undefined {
  if (!distributions || distributions.length < 3) return undefined;
  return {
    good: Math.round((distributions[0]?.proportion ?? 0) * 100),
    needsImprovement: Math.round((distributions[1]?.proportion ?? 0) * 100),
    poor: Math.round((distributions[2]?.proportion ?? 0) * 100),
  };
}

function parsePsiFieldMetrics(
  loadingExp: Record<string, unknown> | undefined,
  source: FieldData["source"],
  strategy: Strategy,
): FieldData | null {
  if (!loadingExp || !loadingExp.metrics) return null;
  const metrics = loadingExp.metrics as Record<
    string,
    { percentile?: number; distributions?: Array<{ proportion?: number }> }
  >;

  const lcpRaw = metrics.LARGEST_CONTENTFUL_PAINT_MS;
  const inpRaw = metrics.INTERACTION_TO_NEXT_PAINT;
  const clsRaw = metrics.CUMULATIVE_LAYOUT_SHIFT_SCORE;
  const ttfbRaw = metrics.EXPERIMENTAL_TIME_TO_FIRST_BYTE;
  const fcpRaw = metrics.FIRST_CONTENTFUL_PAINT_MS;

  if (!lcpRaw && !inpRaw && !clsRaw) return null;

  const lcp: FieldMetric | undefined =
    lcpRaw?.percentile !== undefined
      ? {
          p75: lcpRaw.percentile,
          rating: rateMetric("lcp", lcpRaw.percentile),
          distribution: parseDistribution(lcpRaw.distributions),
        }
      : undefined;

  const inp: FieldMetric | undefined =
    inpRaw?.percentile !== undefined
      ? {
          p75: inpRaw.percentile,
          rating: rateMetric("inp", inpRaw.percentile),
          distribution: parseDistribution(inpRaw.distributions),
        }
      : undefined;

  const clsValue =
    clsRaw?.percentile !== undefined
      ? Math.round((clsRaw.percentile / 100) * 1000) / 1000
      : undefined;
  const cls: FieldMetric | undefined =
    clsValue !== undefined
      ? {
          p75: clsValue,
          rating: rateMetric("cls", clsValue),
          distribution: parseDistribution(clsRaw?.distributions),
        }
      : undefined;

  const ttfb: FieldMetric | undefined =
    ttfbRaw?.percentile !== undefined
      ? {
          p75: ttfbRaw.percentile,
          rating: rateMetric("ttfb", ttfbRaw.percentile),
          distribution: parseDistribution(ttfbRaw.distributions),
        }
      : undefined;

  const fcp: FieldMetric | undefined =
    fcpRaw?.percentile !== undefined
      ? {
          p75: fcpRaw.percentile,
          rating: rateMetric("fcp", fcpRaw.percentile),
          distribution: parseDistribution(fcpRaw.distributions),
        }
      : undefined;

  const coreRatings = [lcp?.rating, inp?.rating, cls?.rating].filter(Boolean);
  const overallPass =
    coreRatings.length > 0 ? coreRatings.every((r) => r === "good") : null;

  return {
    available: true,
    source,
    formFactor: strategy,
    overallPass,
    lcp,
    inp,
    cls,
    ttfb,
    fcp,
  };
}

function dominantSubpart(
  ttfbMs: number,
  resourceLoadDelayMs: number,
  resourceLoadDurationMs: number,
  elementRenderDelayMs: number,
): LcpSubparts["dominantPart"] {
  const entries: Array<[LcpSubparts["dominantPart"], number]> = [
    ["ttfb", ttfbMs],
    ["resource-load-delay", resourceLoadDelayMs],
    ["resource-load-duration", resourceLoadDurationMs],
    ["element-render-delay", elementRenderDelayMs],
  ];
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

function extractLcpSubpartsFromLighthouse(
  audits: Record<string, Record<string, unknown>>,
  totalLcpMs: number,
  ttfbMs: number,
): LcpSubparts | undefined {
  // Try modern Lighthouse lcp-breakdown-insight or prioritize-lcp-image / largest-contentful-paint-element
  const breakdownAudit =
    audits["lcp-breakdown-insight"] || audits["largest-contentful-paint-element"];
  const breakdownDetails = breakdownAudit?.details as
    | {
        items?: Array<Record<string, unknown>>;
      }
    | undefined;

  let lcpSnippet: string | undefined;
  let lcpResourceUrl: string | undefined;
  let parsedTtfb = ttfbMs;
  let resourceLoadDelay = 0;
  let resourceLoadDuration = 0;
  let elementRenderDelay = 0;
  let foundStructuredSubparts = false;

  if (breakdownDetails?.items) {
    for (const item of breakdownDetails.items) {
      // Modern PSI returns { type: 'table', items: [ { subpart, timing, ... } ] } inside items
      if (Array.isArray(item.items)) {
        for (const sub of item.items as Array<Record<string, unknown>>) {
          const label = `${String(sub.subpart || "")} ${String(sub.phase || "")} ${String(sub.label || "")}`.toLowerCase();
          const timing = Number(sub.timing ?? sub.duration ?? 0);
          if (label.includes("ttfb") || label.includes("time to first byte") || label.includes("timetofirstbyte")) {
            parsedTtfb = Math.round(timing);
            foundStructuredSubparts = true;
          } else if (label.includes("load delay") || label.includes("loaddelay")) {
            resourceLoadDelay = Math.round(timing);
            foundStructuredSubparts = true;
          } else if (label.includes("load duration") || label.includes("loadduration") || label.includes("load time")) {
            resourceLoadDuration = Math.round(timing);
            foundStructuredSubparts = true;
          } else if (label.includes("render delay") || label.includes("renderdelay")) {
            elementRenderDelay = Math.round(timing);
            foundStructuredSubparts = true;
          }
          if (sub.node && typeof sub.node === "object") {
            const node = sub.node as { snippet?: string };
            if (node.snippet) lcpSnippet = node.snippet;
          }
        }
      }
      if (item.node && typeof item.node === "object") {
        const node = item.node as { snippet?: string };
        if (node.snippet) lcpSnippet = node.snippet;
      }
      if (item.type === "node" && typeof item.snippet === "string") {
        lcpSnippet = item.snippet;
      }
      if (typeof item.url === "string") {
        lcpResourceUrl = item.url;
      }
    }
  }

  // Fallback check on lcp-discovery-insight for resource URL
  if (!lcpResourceUrl) {
    const discItems = (audits["lcp-discovery-insight"]?.details as { items?: Array<Record<string, unknown>> } | undefined)?.items || [];
    for (const it of discItems) {
      if (typeof it.url === "string") {
        lcpResourceUrl = it.url;
        break;
      }
    }
  }

  // Fallback check on largest-contentful-paint-element for snippet
  if (!lcpSnippet) {
    const lcpEl = audits["largest-contentful-paint-element"]?.details as
      | { items?: Array<{ items?: Array<{ node?: { snippet?: string } }>; node?: { snippet?: string } }> }
      | undefined;
    const first = lcpEl?.items?.[0];
    lcpSnippet = first?.node?.snippet || first?.items?.[0]?.node?.snippet;
  }

  if (foundStructuredSubparts && totalLcpMs > 0) {
    return {
      available: true,
      source: "lighthouse",
      totalMs: Math.round(totalLcpMs),
      ttfbMs: parsedTtfb,
      resourceLoadDelayMs: resourceLoadDelay,
      resourceLoadDurationMs: resourceLoadDuration,
      elementRenderDelayMs: elementRenderDelay,
      dominantPart: dominantSubpart(
        parsedTtfb,
        resourceLoadDelay,
        resourceLoadDuration,
        elementRenderDelay,
      ),
      lcpElementSnippet: lcpSnippet,
      lcpResourceUrl,
    };
  }

  if (totalLcpMs > 0) {
    // Estimate subparts cleanly from Lighthouse TTFB, FCP, and LCP when structured insight isn't present
    const fcpMs = Number(audits["first-contentful-paint"]?.numericValue ?? ttfbMs + 400);
    const safeTtfb = Math.min(Math.round(ttfbMs), Math.round(totalLcpMs));
    const remaining = Math.max(0, Math.round(totalLcpMs) - safeTtfb);
    const estRenderDelay = Math.min(remaining, Math.max(120, Math.round(Math.max(0, totalLcpMs - fcpMs) * 0.45)));
    const estLoadPortion = Math.max(0, remaining - estRenderDelay);
    const estLoadDelay = Math.round(estLoadPortion * 0.45);
    const estLoadDuration = Math.max(0, estLoadPortion - estLoadDelay);

    return {
      available: true,
      source: "estimated",
      totalMs: Math.round(totalLcpMs),
      ttfbMs: safeTtfb,
      resourceLoadDelayMs: estLoadDelay,
      resourceLoadDurationMs: estLoadDuration,
      elementRenderDelayMs: estRenderDelay,
      dominantPart: dominantSubpart(
        safeTtfb,
        estLoadDelay,
        estLoadDuration,
        estRenderDelay,
      ),
      lcpElementSnippet: lcpSnippet,
      lcpResourceUrl,
    };
  }

  return undefined;
}

export async function fetchPageSpeedInsights(
  url: string,
  strategy: Strategy,
  apiKey?: string,
): Promise<{
  field: FieldData | null;
  lab: LabData;
  status: "ok" | "rate-limited" | "error";
  warning?: string;
}> {
  const endpoint = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  endpoint.searchParams.set("url", url);
  endpoint.searchParams.set("strategy", strategy);
  endpoint.searchParams.set("category", "performance");
  if (apiKey) {
    endpoint.searchParams.set("key", apiKey);
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000);
    const res = await fetch(endpoint.toString(), { signal: controller.signal });
    clearTimeout(timeout);

    if (res.status === 429) {
      return {
        field: null,
        lab: {
          available: false,
          source: "none",
          longTasks: [],
          note: "PageSpeed Insights rate-limited (add a free Google API key in Settings for reliable quota).",
        },
        status: "rate-limited",
        warning:
          "Google PageSpeed Insights returned 429 (quota limit without an API key). Live HTTP & Next.js inspection completed; add a free Google PSI API key in Settings to unlock full Lighthouse + CrUX data.",
      };
    }

    if (!res.ok) {
      const text = await res.text();
      return {
        field: null,
        lab: {
          available: false,
          source: "none",
          longTasks: [],
          note: `PSI returned HTTP ${res.status}`,
        },
        status: "error",
        warning: `PageSpeed Insights returned HTTP ${res.status}: ${text.slice(0, 140)}`,
      };
    }

    const data = (await res.json()) as Record<string, unknown>;
    const urlField = parsePsiFieldMetrics(
      data.loadingExperience as Record<string, unknown> | undefined,
      "psi-url",
      strategy,
    );
    const originField = parsePsiFieldMetrics(
      data.originLoadingExperience as Record<string, unknown> | undefined,
      "psi-origin",
      strategy,
    );
    const field = urlField || originField;

    const lhr = data.lighthouseResult as
      | {
          categories?: { performance?: { score?: number } };
          audits?: Record<string, Record<string, unknown>>;
        }
      | undefined;

    if (!lhr?.audits) {
      return {
        field,
        lab: {
          available: false,
          source: "none",
          longTasks: [],
          note: "Lighthouse payload missing in PSI response.",
        },
        status: "ok",
      };
    }

    const audits = lhr.audits;
    const num = (key: string): number | undefined => {
      const val = audits[key]?.numericValue;
      return typeof val === "number" ? Math.round(val) : undefined;
    };

    const clsRaw = audits["cumulative-layout-shift"]?.numericValue;
    const cls = typeof clsRaw === "number" ? Math.round(clsRaw * 1000) / 1000 : undefined;
    const perfScore =
      typeof lhr.categories?.performance?.score === "number"
        ? Math.round(lhr.categories.performance.score * 100)
        : undefined;

    const totalBytes = num("total-byte-weight");
    const savingsBytesOf = (key: string): number | undefined => {
      const a = audits[key];
      if (!a) return undefined;
      const d = a.details as
        | { overallSavingsBytes?: number; items?: Array<{ wastedBytes?: number }> }
        | undefined;
      if (typeof d?.overallSavingsBytes === "number" && d.overallSavingsBytes > 0) {
        return Math.round(d.overallSavingsBytes);
      }
      if (Array.isArray(d?.items) && d.items.length > 0) {
        const sum = d.items.reduce((acc, it) => acc + (Number(it.wastedBytes) || 0), 0);
        if (sum > 0) return Math.round(sum);
      }
      const nv = a.numericValue;
      return typeof nv === "number" && nv > 0 ? Math.round(nv) : undefined;
    };
    const unusedJsBytes = savingsBytesOf("unused-javascript");
    const unusedCssBytes = savingsBytesOf("unused-css-rules");

    // Extract full resource-summary (Scripts, Images, Fonts, CSS, HTML, Media, Third-Party)
    let totalJsKb: number | undefined;
    const resourceItems = (
      audits["resource-summary"]?.details as
        | {
            items?: Array<{
              resourceType?: string;
              label?: string;
              requestCount?: number;
              transferSize?: number;
            }>;
          }
        | undefined
    )?.items;
    const resourceSummary: ResourceSummaryItem[] = [];
    if (Array.isArray(resourceItems)) {
      for (const item of resourceItems) {
        if (!item.resourceType) continue;
        const transferKb = Math.round(((Number(item.transferSize) || 0) / 1024) * 10) / 10;
        if (item.resourceType === "script" && transferKb > 0) {
          totalJsKb = transferKb;
        }
        if (item.resourceType !== "total" && (transferKb > 0 || (item.requestCount ?? 0) > 0)) {
          resourceSummary.push({
            resourceType: item.resourceType,
            label: item.label || item.resourceType,
            requestCount: Number(item.requestCount) || 0,
            transferKb,
          });
        }
      }
    }

    // Extract network-requests summary & visual waterfall items
    const networkReqItems =
      (audits["network-requests"]?.details as
        | {
            items?: Array<{
              url?: string;
              protocol?: string;
              resourceType?: string;
              priority?: string;
              statusCode?: number;
              transferSize?: number;
              networkRequestTime?: number;
              networkEndTime?: number;
              rendererStartTime?: number;
              entity?: string;
              isLinkPreload?: boolean;
            }>;
          }
        | undefined)?.items || [];
    let totalRequests: number | undefined;
    let uniqueOrigins: number | undefined;
    let primaryProtocol: string | undefined;
    const networkWaterfall: NetworkWaterfallItem[] = [];
    if (networkReqItems.length > 0) {
      let mainOrigin = "";
      try {
        mainOrigin = new URL(networkReqItems[0]?.url || url).origin;
      } catch {
        try {
          mainOrigin = new URL(url).origin;
        } catch {
          mainOrigin = "";
        }
      }

      const httpReqs = networkReqItems.filter(
        (r) => typeof r.url === "string" && /^https?:\/\//i.test(r.url),
      );
      totalRequests = httpReqs.length || networkReqItems.length;
      const origins = new Set<string>();
      const protoCounts = new Map<string, number>();

      for (const req of httpReqs) {
        let reqOrigin = "";
        if (req.url) {
          try {
            reqOrigin = new URL(req.url).origin;
            origins.add(reqOrigin);
          } catch {
            // ignore
          }
        }
        if (req.protocol && req.protocol !== "data" && req.protocol !== "blob") {
          const p = req.protocol.toLowerCase();
          protoCounts.set(p, (protoCounts.get(p) ?? 0) + 1);
        }

        const startMs = Math.max(
          0,
          Math.round(Number(req.networkRequestTime ?? req.rendererStartTime ?? 0)),
        );
        const rawEnd = Number(req.networkEndTime ?? startMs);
        const endMs = Math.max(startMs, Math.round(rawEnd));
        const durationMs = Math.max(1, endMs - startMs);
        const transferKb = Math.round(((Number(req.transferSize) || 0) / 1024) * 10) / 10;

        networkWaterfall.push({
          url: String(req.url),
          resourceType: String(req.resourceType || "Other"),
          protocol: String(req.protocol || "h2").toLowerCase(),
          statusCode: Number(req.statusCode) || 200,
          priority: String(req.priority || "Medium"),
          transferKb,
          startMs,
          endMs,
          durationMs,
          entity: req.entity,
          isThirdParty: Boolean(mainOrigin && reqOrigin && reqOrigin !== mainOrigin),
          isLinkPreload: Boolean(req.isLinkPreload),
        });
      }

      networkWaterfall.sort((a, b) => a.startMs - b.startMs);
      uniqueOrigins = origins.size;
      const firstProto = httpReqs[0]?.protocol?.toLowerCase();
      if (firstProto && firstProto !== "data") {
        primaryProtocol = firstProto;
      } else if (protoCounts.size > 0) {
        primaryProtocol = Array.from(protoCounts.entries()).sort((a, b) => b[1] - a[1])[0][0];
      }
    }

    // Extract Critical Request Chain & Preconnects (supports both classic and Lighthouse 13 network-dependency-tree-insight)
    let criticalChain: CriticalChainSummary | undefined;
    const preconnectOpportunities: PreconnectOpportunity[] = [];
    const ndtAudit = audits["network-dependency-tree-insight"] || audits["critical-request-chains"];
    const ndtDetails = ndtAudit?.details as
      | {
          type?: string;
          longestChain?: { duration?: number; length?: number; transferSize?: number };
          chains?: Record<string, unknown>;
          items?: Array<{
            title?: string;
            value?: {
              type?: string;
              longestChain?: { duration?: number; length?: number; transferSize?: number };
              chains?: Record<string, unknown>;
              items?: Array<{ url?: string; wastedMs?: number }>;
            };
          }>;
        }
      | undefined;

    let treeChains: Record<string, unknown> | undefined = ndtDetails?.chains;
    let treeLongest = ndtDetails?.longestChain;
    if (ndtDetails?.type === "list" && Array.isArray(ndtDetails.items)) {
      for (const section of ndtDetails.items) {
        if (section.value?.type === "network-tree" || section.value?.chains) {
          treeChains = section.value.chains;
          treeLongest = section.value.longestChain;
        }
        if (
          section.title?.toLowerCase().includes("preconnect") &&
          Array.isArray(section.value?.items)
        ) {
          for (const pc of section.value.items) {
            if (typeof pc.url === "string" && Number(pc.wastedMs) > 0) {
              preconnectOpportunities.push({
                url: pc.url,
                wastedMs: Math.round(Number(pc.wastedMs)),
              });
            }
          }
        }
      }
    }

    if (treeLongest || treeChains) {
      let leafUrl: string | undefined;
      let maxDepthFound = 0;
      let longestBytes = 0;
      let longestDur = Number(treeLongest?.duration) || 0;

      const walk = (nodeMap: Record<string, unknown> | undefined, depth: number, pathBytes: number) => {
        if (!nodeMap) return;
        for (const key of Object.keys(nodeMap)) {
          const entry = nodeMap[key] as {
            url?: string;
            transferSize?: number;
            navStartToEndTime?: number;
            isLongest?: boolean;
            request?: { url?: string; transferSize?: number };
            children?: Record<string, unknown>;
          };
          const nodeUrl = entry?.url || entry?.request?.url;
          const nodeBytes = Number(entry?.transferSize ?? entry?.request?.transferSize ?? 0);
          const nextBytes = pathBytes + nodeBytes;
          if (entry?.isLongest || depth >= maxDepthFound) {
            if (depth >= maxDepthFound) maxDepthFound = depth;
            if (nodeUrl) leafUrl = nodeUrl;
            if (nextBytes > longestBytes) longestBytes = nextBytes;
            if (entry?.navStartToEndTime && entry.navStartToEndTime > longestDur) {
              longestDur = entry.navStartToEndTime;
            }
          }
          if (entry?.children) walk(entry.children, depth + 1, nextBytes);
        }
      };
      walk(treeChains, 1, 0);

      criticalChain = {
        longestChainMs: Math.round(longestDur),
        longestChainKb:
          Math.round(((Number(treeLongest?.transferSize) || longestBytes) / 1024) * 10) / 10,
        chainDepth: Number(treeLongest?.length) || maxDepthFound || 1,
        leafUrl,
      };
    }

    // Also check classic uses-rel-preconnect if still present
    const preconnectRaw =
      (audits["uses-rel-preconnect"]?.details as
        | { items?: Array<{ url?: string; wastedMs?: number }> }
        | undefined)?.items || [];
    for (const i of preconnectRaw) {
      if (
        typeof i.url === "string" &&
        Number(i.wastedMs) > 0 &&
        !preconnectOpportunities.some((p) => p.url === i.url)
      ) {
        preconnectOpportunities.push({
          url: String(i.url),
          wastedMs: Math.round(Number(i.wastedMs)),
        });
      }
    }
    preconnectOpportunities.sort((a, b) => b.wastedMs - a.wastedMs);
    preconnectOpportunities.splice(6);

    // Extract Font Display (FOIT/FOUT) issues
    const fontDisplayRaw =
      ((audits["font-display"] || audits["font-display-insight"])?.details as
        | { items?: Array<{ url?: string; wastedMs?: number }> }
        | undefined)?.items || [];
    const fontDisplayIssues: FontDisplayIssue[] = fontDisplayRaw
      .filter((i) => typeof i.url === "string")
      .map((i) => ({
        url: String(i.url),
        wastedMs: Math.round(Number(i.wastedMs) || 0),
      }))
      .sort((a, b) => b.wastedMs - a.wastedMs)
      .slice(0, 6);

    // Extract BFCache failure reasons
    const bfcacheRaw =
      (audits["bf-cache"]?.details as
        | { items?: Array<{ reason?: string; failureType?: string }> }
        | undefined)?.items || [];
    const bfcacheFailureReasons: BfcacheFailureReason[] = bfcacheRaw
      .filter((i) => typeof i.reason === "string" && i.reason.trim().length > 0)
      .map((i) => ({
        reason: String(i.reason),
        failureType: String(i.failureType || "Actionable"),
      }))
      .slice(0, 6);

    // Extract Duplicated JS, Legacy JS, Text Compression & Unminified Asset issues
    const bundleIssues: BundleIssueItem[] = [];
    const extractWastedBytesAudit = (
      auditKey: string,
      issueType: BundleIssueItem["type"],
    ): number | undefined => {
      const auditObj = audits[auditKey];
      if (!auditObj) return undefined;
      const details = auditObj.details as
        | {
            overallSavingsBytes?: number;
            items?: Array<{ url?: string; source?: string; wastedBytes?: number }>;
          }
        | undefined;
      const items = details?.items || [];
      for (const it of items.slice(0, 4)) {
        const wb = Number(it.wastedBytes) || 0;
        const label = it.url || it.source;
        if (wb >= 2048 && label) {
          bundleIssues.push({
            url: String(label),
            wastedKb: Math.round((wb / 1024) * 10) / 10,
            type: issueType,
          });
        }
      }
      const totalB =
        typeof details?.overallSavingsBytes === "number"
          ? details.overallSavingsBytes
          : items.reduce((s, it) => s + (Number(it.wastedBytes) || 0), 0);
      return totalB > 0 ? Math.round((totalB / 1024) * 10) / 10 : undefined;
    };

    const duplicatedJsKb =
      extractWastedBytesAudit("duplicated-javascript", "duplicated") ??
      extractWastedBytesAudit("duplicated-javascript-insight", "duplicated");
    const legacyJsKb =
      extractWastedBytesAudit("legacy-javascript", "legacy") ??
      extractWastedBytesAudit("legacy-javascript-insight", "legacy");
    const uncompressedKb = extractWastedBytesAudit("uses-text-compression", "uncompressed");
    const unminifiedJsKb = extractWastedBytesAudit("unminified-javascript", "unminified") ?? 0;
    const unminifiedCssKb = extractWastedBytesAudit("unminified-css", "unminified") ?? 0;
    const unminifiedKb =
      unminifiedJsKb + unminifiedCssKb > 0
        ? Math.round((unminifiedJsKb + unminifiedCssKb) * 10) / 10
        : undefined;

    bundleIssues.sort((a, b) => b.wastedKb - a.wastedKb);

    // Extract DOM Tree Metrics (total nodes, max depth, max children) — supports Lighthouse 13 dom-size-insight
    let domNodes = num("dom-size") ?? num("dom-size-insight");
    let domMetrics: DomTreeMetrics | undefined;
    const domDetailItems =
      ((audits["dom-size"] || audits["dom-size-insight"])?.details as
        | { items?: Array<{ statistic?: string; value?: number | { value?: number } }> }
        | undefined)?.items || [];
    if (domNodes !== undefined || domDetailItems.length > 0) {
      let maxDepth: number | undefined;
      let maxChildren: number | undefined;
      let totalFromItems = domNodes;
      for (const row of domDetailItems) {
        const stat = String(row.statistic || "").toLowerCase();
        const rawVal =
          typeof row.value === "number" ? row.value : Number(row.value?.value ?? NaN);
        if (Number.isNaN(rawVal)) continue;
        if (stat.includes("depth")) maxDepth = Math.round(rawVal);
        else if (stat.includes("child")) maxChildren = Math.round(rawVal);
        else if (stat.includes("total") && totalFromItems === undefined) {
          totalFromItems = Math.round(rawVal);
        }
      }
      if (totalFromItems !== undefined) {
        domNodes = totalFromItems;
        domMetrics = {
          totalNodes: totalFromItems,
          maxDepth,
          maxChildren,
        };
      }
    }

    // Extract long tasks
    const longTaskItems =
      (audits["long-tasks"]?.details as { items?: Array<{ url?: string; duration?: number; startTime?: number }> } | undefined)?.items || [];
    const longTasks: LongTaskItem[] = longTaskItems.slice(0, 8).map((t) => ({
      url: String(t.url || "unknown"),
      durationMs: Math.round(Number(t.duration || 0)),
      startTimeMs: Math.round(Number(t.startTime || 0)),
    }));

    // Extract Third-Party Summary (post-hydration real blocking ms & transfer size)
    const tpAudit = audits["third-party-summary"] || audits["third-parties-insight"];
    const tpRawItems =
      (tpAudit?.details as {
        items?: Array<{
          entity?: string | { text?: string };
          transferSize?: number;
          blockingTime?: number;
          mainThreadTime?: number;
        }>;
      } | undefined)?.items || [];
    const thirdPartySummary: ThirdPartyLabSummaryItem[] = tpRawItems
      .map((item) => {
        const entityName =
          typeof item.entity === "string"
            ? item.entity
            : item.entity?.text || "Third-Party";
        return {
          entity: entityName,
          transferKb: Math.round(((Number(item.transferSize) || 0) / 1024) * 10) / 10,
          blockingTimeMs: Math.round(Number(item.blockingTime) || 0),
          mainThreadTimeMs: Math.round(Number(item.mainThreadTime) || 0),
        };
      })
      .filter((i) => i.transferKb > 0 || i.mainThreadTimeMs > 0 || i.blockingTimeMs > 0)
      .sort(
        (a, b) =>
          b.blockingTimeMs - a.blockingTimeMs ||
          b.mainThreadTimeMs - a.mainThreadTimeMs ||
          b.transferKb - a.transferKb,
      )
      .slice(0, 8);

    // Extract Main-Thread Work Breakdown
    const mtRawItems =
      (audits["mainthread-work-breakdown"]?.details as {
        items?: Array<{ group?: string; groupLabel?: string; duration?: number }>;
      } | undefined)?.items || [];
    const mainThreadBreakdown: MainThreadBreakdownItem[] = mtRawItems
      .map((item) => ({
        group: String(item.group || "other"),
        groupLabel: String(item.groupLabel || item.group || "Other"),
        durationMs: Math.round(Number(item.duration) || 0),
      }))
      .filter((i) => i.durationMs > 0)
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, 6);

    // Extract Script Bootup Time per script URL
    const bootupRawItems =
      (audits["bootup-time"]?.details as {
        items?: Array<{
          url?: string;
          total?: number;
          scripting?: number;
          scriptParseCompile?: number;
        }>;
      } | undefined)?.items || [];
    const scriptBootupItems: ScriptBootupItem[] = bootupRawItems
      .map((item) => ({
        url: String(item.url || "unknown"),
        totalMs: Math.round(Number(item.total) || 0),
        scriptingMs: Math.round(Number(item.scripting) || 0),
        scriptParseCompileMs: Math.round(Number(item.scriptParseCompile) || 0),
      }))
      .filter((i) => i.totalMs > 0)
      .sort((a, b) => b.totalMs - a.totalMs)
      .slice(0, 8);

    // Extract CLS Culprits (layout-shift-elements / cls-culprits-insight)
    const clsAudit = audits["layout-shift-elements"] || audits["cls-culprits-insight"];
    const clsRawItems =
      (clsAudit?.details as {
        items?: Array<{
          node?: { snippet?: string; selector?: string };
          score?: number;
          items?: Array<{ node?: { snippet?: string; selector?: string }; score?: number }>;
        }>;
      } | undefined)?.items || [];
    const clsCulprits: ClsCulpritItem[] = [];
    for (const item of clsRawItems) {
      if (item.node?.snippet && typeof item.score === "number") {
        clsCulprits.push({
          snippet: item.node.snippet,
          selector: item.node.selector,
          score: Math.round(item.score * 1000) / 1000,
        });
      } else if (Array.isArray(item.items)) {
        for (const sub of item.items) {
          if (sub.node?.snippet && typeof sub.score === "number") {
            clsCulprits.push({
              snippet: sub.node.snippet,
              selector: sub.node.selector,
              score: Math.round(sub.score * 1000) / 1000,
            });
          }
        }
      }
    }
    clsCulprits.sort((a, b) => b.score - a.score);

    // Extract Render-Blocking Resources
    const rbAudit = audits["render-blocking-resources"] || audits["render-blocking-insight"];
    const rbRawItems =
      (rbAudit?.details as {
        items?: Array<{ url?: string; wastedMs?: number; totalBytes?: number }>;
      } | undefined)?.items || [];
    const renderBlockingResources: RenderBlockingItem[] = rbRawItems
      .filter((i) => typeof i.url === "string")
      .map((i) => ({
        url: String(i.url),
        wastedMs: Math.round(Number(i.wastedMs) || 0),
        totalKb:
          typeof i.totalBytes === "number"
            ? Math.round((i.totalBytes / 1024) * 10) / 10
            : undefined,
      }))
      .sort((a, b) => b.wastedMs - a.wastedMs)
      .slice(0, 8);

    // Extract Unused JS & CSS per-file items
    const unusedJsRawItems =
      (audits["unused-javascript"]?.details as {
        items?: Array<{ url?: string; wastedBytes?: number; totalBytes?: number; wastedPercent?: number }>;
      } | undefined)?.items || [];
    const unusedJsItems: UnusedAssetItem[] = unusedJsRawItems
      .filter((i) => typeof i.url === "string" && Number(i.wastedBytes) > 0)
      .map((i) => ({
        url: String(i.url),
        wastedKb: Math.round((Number(i.wastedBytes) / 1024) * 10) / 10,
        totalKb: Math.round(((Number(i.totalBytes) || 0) / 1024) * 10) / 10,
        wastedPercent:
          typeof i.wastedPercent === "number" ? Math.round(i.wastedPercent) : undefined,
      }))
      .sort((a, b) => b.wastedKb - a.wastedKb)
      .slice(0, 6);

    const unusedCssRawItems =
      (audits["unused-css-rules"]?.details as {
        items?: Array<{ url?: string; wastedBytes?: number; totalBytes?: number }>;
      } | undefined)?.items || [];
    const unusedCssItems: UnusedAssetItem[] = unusedCssRawItems
      .filter((i) => typeof i.url === "string" && Number(i.wastedBytes) > 0)
      .map((i) => ({
        url: String(i.url),
        wastedKb: Math.round((Number(i.wastedBytes) / 1024) * 10) / 10,
        totalKb: Math.round(((Number(i.totalBytes) || 0) / 1024) * 10) / 10,
      }))
      .sort((a, b) => b.wastedKb - a.wastedKb)
      .slice(0, 6);

    // Extract Image Optimization Opportunities
    const imageAuditDefs: Array<{ id: string; label: string }> = [
      { id: "image-delivery-insight", label: "Improve image delivery" },
      { id: "modern-image-formats", label: "Serve next-gen AVIF / WebP" },
      { id: "uses-responsive-images", label: "Properly size responsive images" },
      { id: "offscreen-images", label: "Defer offscreen images" },
      { id: "uses-optimized-images", label: "Efficiently encode images" },
    ];
    const imageOpportunities: ImageOpportunityItem[] = [];
    for (const def of imageAuditDefs) {
      const a = audits[def.id];
      if (!a) continue;
      const details = a.details as
        | {
            overallSavingsBytes?: number;
            overallSavingsMs?: number;
            items?: Array<{ wastedBytes?: number }>;
          }
        | undefined;
      const items = details?.items || [];
      const sumBytes =
        typeof details?.overallSavingsBytes === "number"
          ? details.overallSavingsBytes
          : items.reduce((acc, it) => acc + (Number(it.wastedBytes) || 0), 0);
      if (sumBytes >= 10240 && items.length > 0) {
        imageOpportunities.push({
          auditId: def.id,
          label: def.label,
          wastedKb: Math.round((sumBytes / 1024) * 10) / 10,
          wastedMs:
            typeof details?.overallSavingsMs === "number"
              ? Math.round(details.overallSavingsMs)
              : undefined,
          itemCount: items.length,
        });
      }
    }

    // Extract Static Asset Cache TTL issues
    const cacheTtlAudit = audits["uses-long-cache-ttl"] || audits["cache-insight"];
    const cacheTtlDetails = cacheTtlAudit?.details as
      | { items?: Array<{ wastedBytes?: number }> }
      | undefined;
    const cacheTtlItems = cacheTtlDetails?.items || [];
    const cacheTtlIssueCount = cacheTtlItems.length > 0 ? cacheTtlItems.length : undefined;
    const cacheTtlBytes = cacheTtlItems.reduce((acc, it) => acc + (Number(it.wastedBytes) || 0), 0);
    const cacheTtlWastedKb =
      cacheTtlBytes > 0 ? Math.round((cacheTtlBytes / 1024) * 10) / 10 : undefined;

    const lcpMs = num("largest-contentful-paint");
    const ttfbMs = num("server-response-time");
    const lcpSubparts =
      lcpMs !== undefined
        ? extractLcpSubpartsFromLighthouse(audits, lcpMs, ttfbMs ?? 0)
        : undefined;

    const lab: LabData = {
      available: true,
      source: "pagespeed-insights",
      performanceScore: perfScore,
      lcpMs,
      tbtMs: num("total-blocking-time"),
      cls,
      fcpMs: num("first-contentful-paint"),
      siMs: num("speed-index"),
      ttfbMs,
      totalByteWeightKb: totalBytes ? Math.round((totalBytes / 1024) * 10) / 10 : undefined,
      totalJsKb,
      unusedJsKb: unusedJsBytes ? Math.round((unusedJsBytes / 1024) * 10) / 10 : undefined,
      unusedCssKb: unusedCssBytes ? Math.round((unusedCssBytes / 1024) * 10) / 10 : undefined,
      mainThreadWorkMs: num("mainthread-work-breakdown"),
      bootupTimeMs: num("bootup-time"),
      domNodes,
      domMetrics,
      longTasks,
      lcpSubparts,
      thirdPartySummary: thirdPartySummary.length > 0 ? thirdPartySummary : undefined,
      mainThreadBreakdown: mainThreadBreakdown.length > 0 ? mainThreadBreakdown : undefined,
      scriptBootupItems: scriptBootupItems.length > 0 ? scriptBootupItems : undefined,
      clsCulprits: clsCulprits.length > 0 ? clsCulprits.slice(0, 6) : undefined,
      renderBlockingResources:
        renderBlockingResources.length > 0 ? renderBlockingResources : undefined,
      unusedJsItems: unusedJsItems.length > 0 ? unusedJsItems : undefined,
      unusedCssItems: unusedCssItems.length > 0 ? unusedCssItems : undefined,
      imageOpportunities: imageOpportunities.length > 0 ? imageOpportunities : undefined,
      cacheTtlIssueCount,
      cacheTtlWastedKb,
      resourceSummary: resourceSummary.length > 0 ? resourceSummary : undefined,
      networkWaterfall: networkWaterfall.length > 0 ? networkWaterfall.slice(0, 60) : undefined,
      totalRequests,
      uniqueOrigins,
      primaryProtocol,
      criticalChain,
      preconnectOpportunities:
        preconnectOpportunities.length > 0 ? preconnectOpportunities : undefined,
      fontDisplayIssues: fontDisplayIssues.length > 0 ? fontDisplayIssues : undefined,
      bfcacheFailureReasons:
        bfcacheFailureReasons.length > 0 ? bfcacheFailureReasons : undefined,
      duplicatedJsKb,
      legacyJsKb,
      uncompressedKb,
      unminifiedKb,
      bundleIssues: bundleIssues.length > 0 ? bundleIssues.slice(0, 8) : undefined,
    };

    return { field, lab, status: "ok" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "PSI request failed";
    return {
      field: null,
      lab: {
        available: false,
        source: "none",
        longTasks: [],
        note: msg,
      },
      status: "error",
      warning: `PageSpeed Insights unavailable (${msg}). Continuing with live Next.js HTTP/DOM inspection.`,
    };
  }
}

export async function fetchCruxRecord(
  url: string,
  origin: string,
  strategy: Strategy,
  apiKey?: string,
): Promise<{ field: FieldData | null; status: "ok" | "no-data" | "skipped" | "error" }> {
  if (!apiKey) {
    return { field: null, status: "skipped" };
  }

  const formFactor = strategy === "mobile" ? "PHONE" : "DESKTOP";
  const endpoint = `https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(apiKey)}`;

  async function query(body: Record<string, string>, source: "crux-url" | "crux-origin"): Promise<FieldData | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, formFactor }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return null;
    const json = (await res.json()) as {
      record?: {
        metrics?: Record<
          string,
          {
            percentiles?: { p75?: number | string };
            histogram?: Array<{ density?: number }>;
            fractions?: Record<string, number>;
          }
        >;
        collectionPeriod?: {
          firstDate?: { year: number; month: number; day: number };
          lastDate?: { year: number; month: number; day: number };
        };
      };
    };

    const m = json.record?.metrics;
    if (!m) return null;

    const toDist = (hist?: Array<{ density?: number }>): Distribution | undefined => {
      if (!hist || hist.length < 3) return undefined;
      return {
        good: Math.round((hist[0]?.density ?? 0) * 100),
        needsImprovement: Math.round((hist[1]?.density ?? 0) * 100),
        poor: Math.round((hist[2]?.density ?? 0) * 100),
      };
    };

    const parseNum = (v: number | string | undefined): number | undefined => {
      if (v === undefined) return undefined;
      const n = Number(v);
      return Number.isNaN(n) ? undefined : n;
    };

    const lcpVal = parseNum(m.largest_contentful_paint?.percentiles?.p75);
    const inpVal = parseNum(m.interaction_to_next_paint?.percentiles?.p75);
    const clsVal = parseNum(m.cumulative_layout_shift?.percentiles?.p75);
    const ttfbVal = parseNum(m.experimental_time_to_first_byte?.percentiles?.p75);
    const fcpVal = parseNum(m.first_contentful_paint?.percentiles?.p75);
    const rttVal = parseNum(m.round_trip_time?.percentiles?.p75);

    const lcp: FieldMetric | undefined =
      lcpVal !== undefined
        ? { p75: Math.round(lcpVal), rating: rateMetric("lcp", lcpVal), distribution: toDist(m.largest_contentful_paint?.histogram) }
        : undefined;
    const inp: FieldMetric | undefined =
      inpVal !== undefined
        ? { p75: Math.round(inpVal), rating: rateMetric("inp", inpVal), distribution: toDist(m.interaction_to_next_paint?.histogram) }
        : undefined;
    const cls: FieldMetric | undefined =
      clsVal !== undefined
        ? { p75: Math.round(clsVal * 1000) / 1000, rating: rateMetric("cls", clsVal), distribution: toDist(m.cumulative_layout_shift?.histogram) }
        : undefined;
    const ttfb: FieldMetric | undefined =
      ttfbVal !== undefined
        ? { p75: Math.round(ttfbVal), rating: rateMetric("ttfb", ttfbVal), distribution: toDist(m.experimental_time_to_first_byte?.histogram) }
        : undefined;
    const fcp: FieldMetric | undefined =
      fcpVal !== undefined
        ? { p75: Math.round(fcpVal), rating: rateMetric("fcp", fcpVal), distribution: toDist(m.first_contentful_paint?.histogram) }
        : undefined;
    const rtt: FieldMetric | undefined =
      rttVal !== undefined
        ? { p75: Math.round(rttVal), rating: rateMetric("rtt", rttVal), distribution: toDist(m.round_trip_time?.histogram) }
        : undefined;

    // Navigation types (bfcache restore %, navigate, reload, prerender)
    const navFractions = m.navigation_types?.fractions;
    const navigationTypes: NavigationTypesBreakdown | undefined = navFractions
      ? {
          navigate: Math.round((navFractions.navigate ?? 0) * 100),
          navigateCache: Math.round((navFractions.navigate_cache ?? 0) * 100),
          reload: Math.round((navFractions.reload ?? 0) * 100),
          restore: Math.round((navFractions.restore ?? 0) * 100),
          backForward: Math.round((navFractions.back_forward ?? 0) * 100),
          backForwardCache: Math.round((navFractions.back_forward_cache ?? 0) * 100),
          prerender: Math.round((navFractions.prerender ?? 0) * 100),
        }
      : undefined;

    // LCP resource type (image vs text)
    const lcpResFractions = m.largest_contentful_paint_resource_type?.fractions;
    const lcpResourceType = lcpResFractions
      ? {
          imagePct: Math.round((lcpResFractions.image ?? 0) * 100),
          textPct: Math.round((lcpResFractions.text ?? 0) * 100),
        }
      : undefined;

    // Real-user field LCP image subparts (p75)
    const fieldSubTtfb = parseNum(m.largest_contentful_paint_image_time_to_first_byte?.percentiles?.p75);
    const fieldSubLoadDelay = parseNum(m.largest_contentful_paint_image_resource_load_delay?.percentiles?.p75);
    const fieldSubLoadDur = parseNum(m.largest_contentful_paint_image_resource_load_duration?.percentiles?.p75);
    const fieldSubRenderDelay = parseNum(m.largest_contentful_paint_image_element_render_delay?.percentiles?.p75);

    const fieldLcpSubparts =
      fieldSubTtfb !== undefined &&
      (fieldSubLoadDelay !== undefined ||
        fieldSubLoadDur !== undefined ||
        fieldSubRenderDelay !== undefined)
        ? {
            ttfbMs: Math.round(fieldSubTtfb),
            resourceLoadDelayMs: Math.round(fieldSubLoadDelay ?? 0),
            resourceLoadDurationMs: Math.round(fieldSubLoadDur ?? 0),
            elementRenderDelayMs: Math.round(fieldSubRenderDelay ?? 0),
          }
        : undefined;

    const core = [lcp?.rating, inp?.rating, cls?.rating].filter(Boolean);
    const cp = json.record?.collectionPeriod;
    const fmtDate = (d?: { year: number; month: number; day: number }) =>
      d ? `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` : "";

    return {
      available: true,
      source,
      formFactor: strategy,
      overallPass: core.length > 0 ? core.every((r) => r === "good") : null,
      collectionPeriod:
        cp?.firstDate && cp?.lastDate
          ? { firstDate: fmtDate(cp.firstDate), lastDate: fmtDate(cp.lastDate) }
          : undefined,
      lcp,
      inp,
      cls,
      ttfb,
      fcp,
      rtt,
      navigationTypes,
      lcpResourceType,
      fieldLcpSubparts,
    };
  }

  try {
    const byUrl = await query({ url }, "crux-url");
    if (byUrl) return { field: byUrl, status: "ok" };

    const byOrigin = await query({ origin }, "crux-origin");
    if (byOrigin) return { field: byOrigin, status: "ok" };

    return { field: null, status: "no-data" };
  } catch {
    return { field: null, status: "error" };
  }
}

export async function fetchCruxHistory(
  url: string,
  origin: string,
  strategy: Strategy,
  apiKey?: string,
): Promise<CruxHistoryData | undefined> {
  if (!apiKey) return undefined;

  const formFactor = strategy === "mobile" ? "PHONE" : "DESKTOP";
  const endpoint = `https://chromeuxreport.googleapis.com/v1/records:queryHistoryRecord?key=${encodeURIComponent(apiKey)}`;
  const metrics = [
    "largest_contentful_paint",
    "interaction_to_next_paint",
    "cumulative_layout_shift",
    "experimental_time_to_first_byte",
    "first_contentful_paint",
  ];

  async function queryHistory(
    target: Record<string, string>,
    source: "crux-history-url" | "crux-history-origin",
  ): Promise<CruxHistoryData | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...target, formFactor, metrics }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return null;
    const json = (await res.json()) as {
      record?: {
        collectionPeriods?: Array<{
          lastDate?: { year: number; month: number; day: number };
        }>;
        metrics?: Record<
          string,
          { percentilesTimeseries?: { p75s?: Array<number | string | null> } }
        >;
      };
    };

    const periods = json.record?.collectionPeriods;
    const m = json.record?.metrics;
    if (!periods || periods.length === 0 || !m) return null;

    const toNum = (v: number | string | null | undefined): number | undefined => {
      if (v === null || v === undefined) return undefined;
      const n = Number(v);
      return Number.isNaN(n) ? undefined : n;
    };

    const lcpSeries = m.largest_contentful_paint?.percentilesTimeseries?.p75s || [];
    const inpSeries = m.interaction_to_next_paint?.percentilesTimeseries?.p75s || [];
    const clsSeries = m.cumulative_layout_shift?.percentilesTimeseries?.p75s || [];
    const ttfbSeries = m.experimental_time_to_first_byte?.percentilesTimeseries?.p75s || [];
    const fcpSeries = m.first_contentful_paint?.percentilesTimeseries?.p75s || [];

    const allPoints: CruxHistoryPoint[] = periods.map((p, idx) => {
      const ld = p.lastDate;
      const endDate = ld
        ? `${ld.year}-${String(ld.month).padStart(2, "0")}-${String(ld.day).padStart(2, "0")}`
        : `W${idx + 1}`;
      const lcpRaw = toNum(lcpSeries[idx]);
      const inpRaw = toNum(inpSeries[idx]);
      const clsRaw = toNum(clsSeries[idx]);
      const ttfbRaw = toNum(ttfbSeries[idx]);
      const fcpRaw = toNum(fcpSeries[idx]);
      return {
        endDate,
        lcpMs: lcpRaw !== undefined ? Math.round(lcpRaw) : undefined,
        inpMs: inpRaw !== undefined ? Math.round(inpRaw) : undefined,
        cls: clsRaw !== undefined ? Math.round(clsRaw * 1000) / 1000 : undefined,
        ttfbMs: ttfbRaw !== undefined ? Math.round(ttfbRaw) : undefined,
        fcpMs: fcpRaw !== undefined ? Math.round(fcpRaw) : undefined,
      };
    });

    // Keep the most recent 12 weekly rolling windows (~3 months)
    const points = allPoints.slice(-12);
    if (points.length < 2) return null;

    const deltaOf = (getter: (pt: CruxHistoryPoint) => number | undefined): number | undefined => {
      const vals = points.map(getter).filter((v): v is number => v !== undefined);
      if (vals.length < 2) return undefined;
      return Math.round((vals[vals.length - 1] - vals[0]) * 1000) / 1000;
    };

    return {
      available: true,
      source,
      points,
      deltas: {
        lcpMs: deltaOf((p) => p.lcpMs),
        inpMs: deltaOf((p) => p.inpMs),
        cls: deltaOf((p) => p.cls),
        ttfbMs: deltaOf((p) => p.ttfbMs),
      },
    };
  }

  try {
    const byUrl = await queryHistory({ url }, "crux-history-url");
    if (byUrl) return byUrl;
    const byOrigin = await queryHistory({ origin }, "crux-history-origin");
    if (byOrigin) return byOrigin;
    return undefined;
  } catch {
    return undefined;
  }
}
