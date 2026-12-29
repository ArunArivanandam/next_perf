import type {
  Distribution,
  FieldData,
  FieldMetric,
  LabData,
  LcpSubparts,
  LongTaskItem,
  MetricRating,
  Strategy,
} from "./types";

export function rateMetric(
  metric: "lcp" | "inp" | "cls" | "ttfb" | "fcp",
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
          const label = String(sub.subpart || sub.phase || sub.label || "").toLowerCase();
          const timing = Number(sub.timing ?? sub.duration ?? 0);
          if (label.includes("ttfb") || label.includes("time to first byte")) {
            parsedTtfb = Math.round(timing);
            foundStructuredSubparts = true;
          } else if (label.includes("load delay")) {
            resourceLoadDelay = Math.round(timing);
            foundStructuredSubparts = true;
          } else if (label.includes("load duration") || label.includes("load time")) {
            resourceLoadDuration = Math.round(timing);
            foundStructuredSubparts = true;
          } else if (label.includes("render delay")) {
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
      if (typeof item.url === "string") {
        lcpResourceUrl = item.url;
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
    const unusedJsBytes = num("unused-javascript");
    const unusedCssBytes = num("unused-css-rules");

    // Extract JS resource bytes from resource-summary
    let totalJsKb: number | undefined;
    const resourceItems = (audits["resource-summary"]?.details as { items?: Array<{ resourceType?: string; transferSize?: number }> } | undefined)?.items;
    const scriptRow = resourceItems?.find((i) => i.resourceType === "script");
    if (scriptRow?.transferSize) {
      totalJsKb = Math.round((scriptRow.transferSize / 1024) * 10) / 10;
    }

    // Extract long tasks
    const longTaskItems = (audits["long-tasks"]?.details as { items?: Array<{ url?: string; duration?: number; startTime?: number }> } | undefined)?.items || [];
    const longTasks: LongTaskItem[] = longTaskItems.slice(0, 8).map((t) => ({
      url: String(t.url || "unknown"),
      durationMs: Math.round(Number(t.duration || 0)),
      startTimeMs: Math.round(Number(t.startTime || 0)),
    }));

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
      domNodes: num("dom-size"),
      longTasks,
      lcpSubparts,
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
