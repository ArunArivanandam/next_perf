import * as cheerio from "cheerio";
import type {
  FontAuditSummary,
  ImageAuditSummary,
  NextjsInspection,
  ThirdPartyMatch,
} from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

interface ThirdPartySignature {
  name: string;
  category: ThirdPartyMatch["category"];
  inpRisk: ThirdPartyMatch["inpRisk"];
  patterns: RegExp[];
}

const THIRD_PARTY_SIGNATURES: ThirdPartySignature[] = [
  {
    name: "Google Tag Manager",
    category: "Tag Manager",
    inpRisk: "high",
    patterns: [/googletagmanager\.com\/gtm\.js/i, /googletagmanager\.com\/gtag/i],
  },
  {
    name: "Segment",
    category: "Tag Manager",
    inpRisk: "high",
    patterns: [/cdn\.segment\.com/i, /analytics\.js/i],
  },
  {
    name: "Intercom",
    category: "Chat / Support",
    inpRisk: "high",
    patterns: [/widget\.intercom\.io/i, /intercomcdn\.com/i],
  },
  {
    name: "Drift",
    category: "Chat / Support",
    inpRisk: "high",
    patterns: [/js\.driftt\.com/i],
  },
  {
    name: "Zendesk Widget",
    category: "Chat / Support",
    inpRisk: "high",
    patterns: [/static\.zdassets\.com/i],
  },
  {
    name: "Crisp Chat",
    category: "Chat / Support",
    inpRisk: "medium",
    patterns: [/client\.crisp\.chat/i],
  },
  {
    name: "HubSpot",
    category: "Marketing / Ads",
    inpRisk: "high",
    patterns: [/js\.hs-scripts\.com/i, /js\.hsforms\.net/i, /js\.hscollectedforms\.net/i],
  },
  {
    name: "Meta / Facebook Pixel",
    category: "Marketing / Ads",
    inpRisk: "high",
    patterns: [/connect\.facebook\.net/i],
  },
  {
    name: "TikTok Pixel",
    category: "Marketing / Ads",
    inpRisk: "high",
    patterns: [/analytics\.tiktok\.com/i],
  },
  {
    name: "Klaviyo",
    category: "Marketing / Ads",
    inpRisk: "high",
    patterns: [/static\.klaviyo\.com/i],
  },
  {
    name: "Hotjar",
    category: "Analytics",
    inpRisk: "high",
    patterns: [/static\.hotjar\.com/i],
  },
  {
    name: "FullStory",
    category: "Analytics",
    inpRisk: "high",
    patterns: [/fullstory\.com/i],
  },
  {
    name: "Microsoft Clarity",
    category: "Analytics",
    inpRisk: "medium",
    patterns: [/clarity\.ms/i],
  },
  {
    name: "PostHog",
    category: "Analytics",
    inpRisk: "medium",
    patterns: [/posthog\.com/i, /i\.posthog\.com/i],
  },
  {
    name: "Google Analytics",
    category: "Analytics",
    inpRisk: "medium",
    patterns: [/google-analytics\.com/i],
  },
  {
    name: "Optimizely / VWO / AB",
    category: "A/B Testing",
    inpRisk: "high",
    patterns: [/cdn\.optimizely\.com/i, /dev\.visualwebsiteoptimizer\.com/i, /abtasty\.com/i],
  },
  {
    name: "Stripe.js",
    category: "Payments",
    inpRisk: "medium",
    patterns: [/js\.stripe\.com/i],
  },
  {
    name: "Sentry",
    category: "Monitoring",
    inpRisk: "low",
    patterns: [/browser\.sentry-cdn\.com/i, /sentry\.io/i],
  },
  {
    name: "Datadog RUM",
    category: "Monitoring",
    inpRisk: "medium",
    patterns: [/datadoghq-browser-agent\.com/i],
  },
];

export function normalizeUrl(raw: string): { normalizedUrl: string; origin: string } {
  let trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  const parsed = new URL(trimmed);
  return {
    normalizedUrl: parsed.toString(),
    origin: parsed.origin,
  };
}

function detectHosting(headers: Headers): NextjsInspection["hostingPlatform"] {
  if (headers.get("x-vercel-id") || headers.get("x-vercel-cache") || headers.get("server")?.toLowerCase().includes("vercel")) {
    return "Vercel";
  }
  if (headers.get("cf-ray") || headers.get("server")?.toLowerCase().includes("cloudflare")) {
    return "Cloudflare";
  }
  if (headers.get("x-amz-cf-id") || headers.get("x-amz-cf-pop") || headers.get("via")?.toLowerCase().includes("cloudfront")) {
    return "AWS / CloudFront";
  }
  if (headers.get("x-nf-request-id") || headers.get("server")?.toLowerCase().includes("netlify")) {
    return "Netlify";
  }
  return "Self-Hosted / Other";
}

async function sampleChunkSizes(baseOrigin: string, chunkUrls: string[]): Promise<number> {
  const unique = Array.from(new Set(chunkUrls)).slice(0, 12);
  if (unique.length === 0) return 0;

  let totalBytes = 0;
  await Promise.all(
    unique.map(async (rawUrl) => {
      try {
        const resolved = rawUrl.startsWith("http")
          ? rawUrl
          : new URL(rawUrl, baseOrigin).toString();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(resolved, {
          method: "HEAD",
          headers: { "User-Agent": USER_AGENT },
          signal: controller.signal,
        });
        clearTimeout(timer);
        const contentLen = res.headers.get("content-length");
        if (contentLen && !Number.isNaN(Number(contentLen))) {
          totalBytes += Number(contentLen);
        }
      } catch {
        // Ignore chunk sampling failures
      }
    }),
  );

  return Math.round((totalBytes / 1024) * 10) / 10;
}

export async function inspectNextJsSite(targetUrl: string): Promise<NextjsInspection> {
  const start = performance.now();
  let redirectCount = 0;
  let currentUrl = targetUrl;
  let response: Response | null = null;

  try {
    // Follow up to 5 redirects manually so we can count redirects accurately
    for (let i = 0; i < 6; i++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        redirectCount += 1;
        currentUrl = new URL(res.headers.get("location")!, currentUrl).toString();
        continue;
      }
      response = res;
      break;
    }

    if (!response) {
      throw new Error("Too many redirects while fetching target URL.");
    }

    const ttfbMs = Math.round(performance.now() - start);
    const html = await response.text();
    const htmlSizeKb = Math.round((Buffer.byteLength(html, "utf8") / 1024) * 10) / 10;
    const headers = response.headers;
    const finalOrigin = new URL(currentUrl).origin;

    const $ = cheerio.load(html);

    // Next.js signals detection
    const detectedSignals: string[] = [];
    const xPoweredBy = headers.get("x-powered-by");
    const xNextjsCache = headers.get("x-nextjs-cache");
    const xNextjsPrerender = headers.get("x-nextjs-prerender");
    const xNextjsStaleTime = headers.get("x-nextjs-stale-time");
    const xMatchedPath = headers.get("x-matched-path");
    const xVercelCache = headers.get("x-vercel-cache");
    const varyHeader = headers.get("vary");
    const cacheControl = headers.get("cache-control");
    const ageHeader = headers.get("age");
    const hasSetCookie = Boolean(headers.get("set-cookie"));

    if (xPoweredBy?.toLowerCase().includes("next.js")) {
      detectedSignals.push(`Header x-powered-by: ${xPoweredBy}`);
    }
    if (xNextjsCache) {
      detectedSignals.push(`Header x-nextjs-cache: ${xNextjsCache}`);
    }
    if (xNextjsPrerender) {
      detectedSignals.push(`Header x-nextjs-prerender: ${xNextjsPrerender}`);
    }
    if (xNextjsStaleTime) {
      detectedSignals.push(`Header x-nextjs-stale-time: ${xNextjsStaleTime}`);
    }
    if (xMatchedPath) {
      detectedSignals.push(`Header x-matched-path: ${xMatchedPath}`);
    }
    if (varyHeader?.toLowerCase().includes("rsc") || varyHeader?.toLowerCase().includes("next-router")) {
      detectedSignals.push(`Vary header includes Next.js App Router RSC negotiation`);
    }

    // Check __NEXT_DATA__ (Pages Router)
    const nextDataEl = $("#__NEXT_DATA__");
    let nextDataKb = 0;
    let buildId: string | null = null;
    const hasPagesMarker = nextDataEl.length > 0;
    if (hasPagesMarker) {
      const nextDataRaw = nextDataEl.html() || "";
      nextDataKb = Math.round((Buffer.byteLength(nextDataRaw, "utf8") / 1024) * 10) / 10;
      detectedSignals.push(`#__NEXT_DATA__ JSON payload (${nextDataKb} KB)`);
      try {
        const parsed = JSON.parse(nextDataRaw) as { buildId?: string };
        if (parsed.buildId) buildId = parsed.buildId;
      } catch {
        // Ignore JSON parse errors
      }
    }

    // Check App Router RSC Flight stream (self.__next_f.push)
    let rscFlightBytes = 0;
    let rscChunkCount = 0;
    let inlineScriptBytes = 0;

    const nextJsChunkUrls: string[] = [];
    const thirdParties: ThirdPartyMatch[] = [];
    const seenThirdPartyNames = new Set<string>();

    let totalScripts = 0;
    let renderBlockingHead = 0;
    let asyncOrDefer = 0;
    let moduleScripts = 0;

    $("script").each((_, el) => {
      totalScripts += 1;
      const $el = $(el);
      const src = $el.attr("src");
      const isAsync = $el.attr("async") !== undefined;
      const isDefer = $el.attr("defer") !== undefined;
      const type = ($el.attr("type") || "").toLowerCase();
      const inHead = $el.parents("head").length > 0;

      if (isAsync || isDefer) asyncOrDefer += 1;
      if (type === "module") moduleScripts += 1;

      if (src) {
        const isBlocking = inHead && !isAsync && !isDefer && type !== "module" && type !== "application/ld+json";
        if (isBlocking) renderBlockingHead += 1;

        if (src.includes("/_next/static/")) {
          nextJsChunkUrls.push(src);
        }

        // Third-party check
        try {
          const resolved = new URL(src, finalOrigin);
          if (resolved.origin !== finalOrigin) {
            for (const sig of THIRD_PARTY_SIGNATURES) {
              if (sig.patterns.some((p) => p.test(resolved.href))) {
                if (!seenThirdPartyNames.has(sig.name)) {
                  seenThirdPartyNames.add(sig.name);
                  thirdParties.push({
                    name: sig.name,
                    category: sig.category,
                    inpRisk: sig.inpRisk,
                    scriptUrl: resolved.href,
                    blocking: isBlocking,
                  });
                }
              }
            }
          }
        } catch {
          // Ignore malformed script src
        }
      } else {
        const inlineContent = $el.html() || "";
        const bytes = Buffer.byteLength(inlineContent, "utf8");
        inlineScriptBytes += bytes;

        if (inlineContent.includes("__next_f.push") || inlineContent.includes("self.__next_f")) {
          rscFlightBytes += bytes;
          rscChunkCount += 1;
        }

        // Also detect inline-injected third-party snippets (GTM, Hotjar, Intercom, Meta Pixel, etc.)
        for (const sig of THIRD_PARTY_SIGNATURES) {
          if (sig.patterns.some((p) => p.test(inlineContent))) {
            if (!seenThirdPartyNames.has(sig.name)) {
              seenThirdPartyNames.add(sig.name);
              thirdParties.push({
                name: sig.name,
                category: sig.category,
                inpRisk: sig.inpRisk,
                scriptUrl: "inline-bootstrap",
                blocking: inHead && !isAsync && !isDefer,
              });
            }
          }
        }
      }
    });

    const hasAppRouterMarker = rscChunkCount > 0 || html.includes("self.__next_f");
    if (hasAppRouterMarker) {
      detectedSignals.push(
        `App Router RSC flight stream (${rscChunkCount} __next_f chunks, ${Math.round((rscFlightBytes / 1024) * 10) / 10} KB)`,
      );
    }

    if (nextJsChunkUrls.length > 0) {
      detectedSignals.push(`${nextJsChunkUrls.length} /_next/static/* JS chunks`);
    }

    if ($('meta[name="next-head-count"]').length > 0 || $('meta[name="next-size-adjust"]').length > 0) {
      detectedSignals.push("Next.js <meta> head markers present");
    }

    if (html.includes("/_next/image")) {
      detectedSignals.push("Uses next/image optimizer (/_next/image)");
    }

    let routerType: NextjsInspection["routerType"] = "unknown";
    if (hasAppRouterMarker && hasPagesMarker) {
      routerType = "hybrid";
    } else if (hasAppRouterMarker) {
      routerType = "app-router";
    } else if (hasPagesMarker) {
      routerType = "pages-router";
    }

    const isNextJs = detectedSignals.length > 0;
    const confidence: NextjsInspection["confidence"] =
      hasAppRouterMarker || hasPagesMarker || nextJsChunkUrls.length > 0 || Boolean(xNextjsCache)
        ? "confirmed"
        : detectedSignals.length > 0
          ? "likely"
          : "not-detected";

    // Stylesheets audit
    let totalStylesheets = 0;
    let renderBlockingCss = 0;
    const cssHosts = new Set<string>();
    $('link[rel="stylesheet"]').each((_, el) => {
      totalStylesheets += 1;
      const $el = $(el);
      const href = $el.attr("href") || "";
      const media = ($el.attr("media") || "").toLowerCase();
      const inHead = $el.parents("head").length > 0;
      if (inHead && media !== "print" && media !== "none") {
        renderBlockingCss += 1;
      }
      try {
        const resolved = new URL(href, finalOrigin);
        if (resolved.origin !== finalOrigin) cssHosts.add(resolved.host);
      } catch {
        // Ignore
      }
    });

    // Images audit (LCP & CLS heuristics)
    const heroCandidates: ImageAuditSummary["heroCandidates"] = [];
    let totalImages = 0;
    let usesNextImageCount = 0;
    let missingDimensionsCount = 0;
    let lazyLoadedHeroCandidates = 0;
    let hasFetchPriorityHigh = false;

    $("img").each((idx, el) => {
      totalImages += 1;
      const $el = $(el);
      const src = $el.attr("src") || $el.attr("srcset") || "";
      const loading = $el.attr("loading")?.toLowerCase();
      const fetchPriority = $el.attr("fetchpriority")?.toLowerCase();
      const width = $el.attr("width");
      const height = $el.attr("height");
      const style = $el.attr("style") || "";
      const hasDimensions = Boolean((width && height) || style.includes("aspect-ratio") || style.includes("position:absolute"));
      const usesNextImg = src.includes("/_next/image") || $el.attr("data-nimg") !== undefined;

      if (usesNextImg) usesNextImageCount += 1;
      if (!hasDimensions) missingDimensionsCount += 1;
      if (fetchPriority === "high") hasFetchPriorityHigh = true;

      if (idx < 6) {
        if (loading === "lazy") lazyLoadedHeroCandidates += 1;
        heroCandidates.push({
          src: src.slice(0, 120),
          loading,
          fetchPriority,
          hasDimensions,
          usesNextImage: usesNextImg,
        });
      }
    });

    const hasImagePreload = $('link[rel="preload"][as="image"]').length > 0;

    // Fonts audit
    const fontHosts = new Set<string>();
    let externalGoogleFontsLinks = 0;
    let preloadedFonts = 0;
    let usesNextFont = html.includes("__className_") || html.includes("/_next/static/media/");

    $('link[rel="stylesheet"]').each((_, el) => {
      const href = $(el).attr("href") || "";
      if (href.includes("fonts.googleapis.com")) {
        externalGoogleFontsLinks += 1;
        fontHosts.add("fonts.googleapis.com");
      }
    });

    $('link[rel="preload"][as="font"]').each((_, el) => {
      preloadedFonts += 1;
      const href = $(el).attr("href") || "";
      if (href.includes("/_next/static/media/")) usesNextFont = true;
      try {
        const resolved = new URL(href, finalOrigin);
        fontHosts.add(resolved.host);
      } catch {
        // Ignore
      }
    });

    const fonts: FontAuditSummary = {
      usesNextFont,
      externalGoogleFontsLinks,
      preloadedFonts,
      fontHosts: Array.from(fontHosts),
    };

    // Cache header evaluation
    const cacheStatusRaw = (xVercelCache || xNextjsCache || "").toUpperCase();
    const isCacheHit = cacheStatusRaw
      ? cacheStatusRaw.includes("HIT") || cacheStatusRaw.includes("PRERENDER") || cacheStatusRaw.includes("STALE")
      : null;
    const isDynamicBypass =
      cacheStatusRaw.includes("MISS") ||
      cacheStatusRaw.includes("BYPASS") ||
      Boolean(cacheControl?.toLowerCase().includes("no-store")) ||
      Boolean(cacheControl?.toLowerCase().includes("private")) ||
      (hasSetCookie && isCacheHit !== true);

    // App Router streaming, Suspense boundaries, PPR & Next.js version hints
    const suspenseMatches = html.match(/<template\s+id=["']B:|<!--\$\?-->/g);
    const suspenseBoundaryCount = suspenseMatches ? suspenseMatches.length : 0;
    const hasSuspenseStreaming =
      suspenseBoundaryCount > 0 || html.includes("$RC(") || html.includes("$RS(");
    const hasPprSignals = Boolean(xNextjsPrerender) && hasSuspenseStreaming;
    const nextJsVersionHint =
      xNextjsPrerender || xNextjsStaleTime
        ? "Next.js 15+ (prerender/stale-time headers)"
        : hasAppRouterMarker
          ? "Next.js 13–15+ (App Router)"
          : hasPagesMarker
            ? "Next.js (Pages Router)"
            : null;

    if (hasPprSignals) {
      detectedSignals.push(`PPR / Prerender + Suspense streaming (${suspenseBoundaryCount} boundaries)`);
    } else if (hasSuspenseStreaming) {
      detectedSignals.push(`React Suspense streaming (${suspenseBoundaryCount} boundaries)`);
    }
    if (hasSetCookie) {
      detectedSignals.push("Response sets Set-Cookie header (can bypass CDN cache)");
    }

    const rscFlightKb = Math.round((rscFlightBytes / 1024) * 10) / 10;
    const rscToHtmlRatio =
      htmlSizeKb > 0 && rscFlightKb > 0 ? Math.min(100, Math.round((rscFlightKb / htmlSizeKb) * 100)) : 0;

    // Sample sizes of Next.js JS chunks in parallel
    const sampledNextJsChunksKb = await sampleChunkSizes(finalOrigin, nextJsChunkUrls);

    return {
      reachable: true,
      finalUrl: currentUrl,
      statusCode: response.status,
      redirectCount,
      measuredTtfbMs: ttfbMs,
      htmlSizeKb,
      contentEncoding: headers.get("content-encoding"),
      serverHeader: headers.get("server"),
      isNextJs,
      confidence,
      routerType,
      detectedSignals,
      buildId,
      hostingPlatform: detectHosting(headers),
      cacheHeaders: {
        cacheControl,
        xVercelCache,
        xNextjsCache,
        xNextjsPrerender,
        xNextjsStaleTime,
        xMatchedPath,
        hasSetCookie,
        age: ageHeader,
        vary: varyHeader,
        isCacheHit,
        isDynamicBypass,
      },
      payloads: {
        nextDataKb,
        rscFlightKb,
        rscChunkCount,
        rscToHtmlRatio,
        inlineScriptKb: Math.round((inlineScriptBytes / 1024) * 10) / 10,
        sampledNextJsChunksKb,
        nextJsChunkCount: nextJsChunkUrls.length,
      },
      renderingSignals: {
        hasSuspenseStreaming,
        suspenseBoundaryCount,
        hasPprSignals,
        nextJsVersionHint,
      },
      scripts: {
        total: totalScripts,
        renderBlockingHead,
        asyncOrDefer,
        moduleScripts,
        thirdPartyCount: thirdParties.length,
        thirdParties,
      },
      stylesheets: {
        total: totalStylesheets,
        renderBlockingHead: renderBlockingCss,
        externalHosts: Array.from(cssHosts),
      },
      images: {
        totalImages,
        usesNextImageCount,
        missingDimensionsCount,
        lazyLoadedHeroCandidates,
        hasFetchPriorityHigh,
        hasImagePreload,
        heroCandidates,
      },
      fonts,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to inspect target URL";
    return {
      reachable: false,
      finalUrl: currentUrl,
      statusCode: 0,
      redirectCount,
      measuredTtfbMs: Math.round(performance.now() - start),
      htmlSizeKb: 0,
      contentEncoding: null,
      serverHeader: null,
      isNextJs: false,
      confidence: "not-detected",
      routerType: "unknown",
      detectedSignals: [],
      buildId: null,
      hostingPlatform: "Self-Hosted / Other",
      cacheHeaders: {
        cacheControl: null,
        xVercelCache: null,
        xNextjsCache: null,
        xNextjsPrerender: null,
        xNextjsStaleTime: null,
        xMatchedPath: null,
        hasSetCookie: false,
        age: null,
        vary: null,
        isCacheHit: null,
        isDynamicBypass: false,
      },
      payloads: {
        nextDataKb: 0,
        rscFlightKb: 0,
        rscChunkCount: 0,
        rscToHtmlRatio: 0,
        inlineScriptKb: 0,
        sampledNextJsChunksKb: 0,
        nextJsChunkCount: 0,
      },
      renderingSignals: {
        hasSuspenseStreaming: false,
        suspenseBoundaryCount: 0,
        hasPprSignals: false,
        nextJsVersionHint: null,
      },
      scripts: {
        total: 0,
        renderBlockingHead: 0,
        asyncOrDefer: 0,
        moduleScripts: 0,
        thirdPartyCount: 0,
        thirdParties: [],
      },
      stylesheets: {
        total: 0,
        renderBlockingHead: 0,
        externalHosts: [],
      },
      images: {
        totalImages: 0,
        usesNextImageCount: 0,
        missingDimensionsCount: 0,
        lazyLoadedHeroCandidates: 0,
        hasFetchPriorityHigh: false,
        hasImagePreload: false,
        heroCandidates: [],
      },
      fonts: {
        usesNextFont: false,
        externalGoogleFontsLinks: 0,
        preloadedFonts: 0,
        fontHosts: [],
      },
      error: message,
    };
  }
}
