import type {
  AuditResult,
  BottleneckTriage,
  ChecklistStage,
  FieldData,
  FieldLabDiscrepancy,
  Finding,
  LabData,
  LcpSubparts,
  NextjsInspection,
} from "./types";

function computePriority(impact: number, confidence: number, effort: number): number {
  return Math.round(((impact * confidence) / Math.max(1, effort)) * 10) / 10;
}

function pickDominantSubpart(
  ttfbMs: number,
  resourceLoadDelayMs: number,
  resourceLoadDurationMs: number,
  elementRenderDelayMs: number,
): LcpSubparts["dominantPart"] {
  const pairs: Array<[LcpSubparts["dominantPart"], number]> = [
    ["ttfb", ttfbMs],
    ["resource-load-delay", resourceLoadDelayMs],
    ["resource-load-duration", resourceLoadDurationMs],
    ["element-render-delay", elementRenderDelayMs],
  ];
  pairs.sort((a, b) => b[1] - a[1]);
  return pairs[0][0];
}

export function buildLcpSubparts(
  field: FieldData,
  lab: LabData,
  nextjs: NextjsInspection,
): LcpSubparts {
  // Prefer real-user CrUX field LCP image subparts when available
  if (field.fieldLcpSubparts) {
    const f = field.fieldLcpSubparts;
    const sum = f.ttfbMs + f.resourceLoadDelayMs + f.resourceLoadDurationMs + f.elementRenderDelayMs;
    const totalMs = field.lcp?.p75 ?? sum;
    return {
      available: true,
      source: "crux-field",
      totalMs: Math.round(totalMs),
      ttfbMs: f.ttfbMs,
      resourceLoadDelayMs: f.resourceLoadDelayMs,
      resourceLoadDurationMs: f.resourceLoadDurationMs,
      elementRenderDelayMs: f.elementRenderDelayMs,
      dominantPart: pickDominantSubpart(
        f.ttfbMs,
        f.resourceLoadDelayMs,
        f.resourceLoadDurationMs,
        f.elementRenderDelayMs,
      ),
      lcpElementSnippet: lab.lcpSubparts?.lcpElementSnippet,
      lcpResourceUrl: lab.lcpSubparts?.lcpResourceUrl,
    };
  }

  if (lab.lcpSubparts?.available) {
    return lab.lcpSubparts;
  }

  const totalMs = field.lcp?.p75 ?? lab.lcpMs ?? Math.max(1400, nextjs.measuredTtfbMs * 2.8);
  const ttfbMs = Math.min(
    totalMs,
    field.ttfb?.p75 ?? lab.ttfbMs ?? nextjs.measuredTtfbMs,
  );
  const remaining = Math.max(0, totalMs - ttfbMs);

  // Heuristic allocation based on observed Next.js & DOM signals
  let loadDelayWeight = 0.35;
  let loadDurationWeight = 0.25;
  let renderDelayWeight = 0.4;

  if (nextjs.images.lazyLoadedHeroCandidates > 0 || (!nextjs.images.hasFetchPriorityHigh && !nextjs.images.hasImagePreload)) {
    loadDelayWeight += 0.2;
  }
  if (nextjs.payloads.rscFlightKb > 150 || nextjs.payloads.nextDataKb > 128 || nextjs.scripts.renderBlockingHead > 0) {
    renderDelayWeight += 0.25;
  }

  const sumW = loadDelayWeight + loadDurationWeight + renderDelayWeight;
  const resourceLoadDelayMs = Math.round(remaining * (loadDelayWeight / sumW));
  const resourceLoadDurationMs = Math.round(remaining * (loadDurationWeight / sumW));
  const elementRenderDelayMs = Math.max(0, Math.round(remaining - resourceLoadDelayMs - resourceLoadDurationMs));

  return {
    available: true,
    source: "estimated",
    totalMs: Math.round(totalMs),
    ttfbMs: Math.round(ttfbMs),
    resourceLoadDelayMs,
    resourceLoadDurationMs,
    elementRenderDelayMs,
    dominantPart: pickDominantSubpart(
      ttfbMs,
      resourceLoadDelayMs,
      resourceLoadDurationMs,
      elementRenderDelayMs,
    ),
  };
}

export function synthesizeFindings(
  field: FieldData,
  lab: LabData,
  nextjs: NextjsInspection,
  lcpSubparts: LcpSubparts,
): Finding[] {
  const findings: Finding[] = [];

  const effectiveTtfb = field.ttfb?.p75 ?? lab.ttfbMs ?? nextjs.measuredTtfbMs;
  const effectiveLcp = field.lcp?.p75 ?? lab.lcpMs;
  const effectiveInp = field.inp?.p75;
  const effectiveCls = field.cls?.p75 ?? lab.cls;

  // 1. Dynamic SSR / Cache Bypass & High TTFB
  if (effectiveTtfb > 800 || (nextjs.cacheHeaders.isDynamicBypass && effectiveTtfb > 450)) {
    const impact = effectiveTtfb > 1400 ? 10 : 8;
    const confidence = nextjs.cacheHeaders.isDynamicBypass ? 9 : 8;
    const effort = 4;
    const evidence: string[] = [
      `TTFB: ${effectiveTtfb} ms (Good threshold ≤ 800 ms)`,
      `Live server TTFB measured: ${nextjs.measuredTtfbMs} ms on ${nextjs.hostingPlatform}`,
    ];
    if (nextjs.cacheHeaders.xVercelCache) evidence.push(`x-vercel-cache: ${nextjs.cacheHeaders.xVercelCache}`);
    if (nextjs.cacheHeaders.xNextjsCache) evidence.push(`x-nextjs-cache: ${nextjs.cacheHeaders.xNextjsCache}`);
    if (nextjs.cacheHeaders.xNextjsStaleTime) evidence.push(`x-nextjs-stale-time: ${nextjs.cacheHeaders.xNextjsStaleTime}`);
    if (nextjs.cacheHeaders.cacheControl) evidence.push(`cache-control: ${nextjs.cacheHeaders.cacheControl}`);
    if (nextjs.cacheHeaders.hasSetCookie) evidence.push("HTML response emits Set-Cookie header, which prevents shared CDN edge caching.");
    if (nextjs.redirectCount > 0) evidence.push(`${nextjs.redirectCount} HTTP redirect(s) before HTML delivery`);

    findings.push({
      id: "ttfb-cache-bypass",
      title: nextjs.cacheHeaders.isDynamicBypass
        ? "Dynamic SSR Bypassing Edge/Route Cache (High TTFB)"
        : "Elevated Server TTFB Blocking LCP Start",
      category: "Caching / Next.js",
      severity: effectiveTtfb > 1400 ? "critical" : "high",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: `Users wait ${effectiveTtfb} ms before receiving the first byte of HTML, eating ${Math.round((lcpSubparts.ttfbMs / Math.max(1, lcpSubparts.totalMs)) * 100)}% of the LCP budget.`,
      evidence,
      rootCause:
        nextjs.routerType === "app-router"
          ? "Route is opting out of static/cached rendering (likely due to uncached `cookies()`/`headers()`, sequential `await` data fetches, or missing Cache Components / `use cache` directives)."
          : "Page is executing `getServerSideProps` or uncached dynamic rendering on every request instead of ISR/CDN caching, or running sequential backend waterfalls.",
      nextJsFix:
        nextjs.routerType === "app-router"
          ? "Move request-specific reads (`cookies()`, `headers()`) behind a `<Suspense>` boundary, parallelize independent fetches with `Promise.all()`, and cache shared catalog/CMS reads with Next.js Cache Components (`'use cache'` + `cacheLife` / `cacheTag`) or ISR."
          : "Convert `getServerSideProps` to ISR (`getStaticProps` + `revalidate`) or set CDN `s-maxage` + `stale-while-revalidate` headers; eliminate sequential API calls.",
      codeHint:
        nextjs.routerType === "app-router"
          ? `async function ProductDetails({ id }: { id: string }) {\n  'use cache';\n  cacheLife('hours');\n  cacheTag(\`product-\${id}\`);\n  return await fetchProduct(id);\n}`
          : `res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');`,
      estimatedHours: "6–12 hrs",
      expectedGain: `-${Math.round(effectiveTtfb * 0.55)} ms TTFB & direct LCP reduction`,
    });
  }

  // 2. INP / Main-Thread Blocking & Third-Party Scripts
  const highRisk3p = nextjs.scripts.thirdParties.filter((s) => s.inpRisk === "high");
  const lab3pBlockingMs = (lab.thirdPartySummary || []).reduce((sum, item) => sum + item.blockingTimeMs, 0);
  const hasInpProblem =
    (effectiveInp !== undefined && effectiveInp > 200) ||
    (lab.tbtMs !== undefined && lab.tbtMs > 250) ||
    lab3pBlockingMs > 150;
  if (hasInpProblem || highRisk3p.length >= 2) {
    const impact = (effectiveInp ?? 0) > 350 || (lab.tbtMs ?? 0) > 600 || lab3pBlockingMs > 400 ? 10 : 8;
    const confidence = effectiveInp !== undefined || lab.longTasks.length > 0 || lab3pBlockingMs > 0 ? 9 : 7;
    const effort = 5;
    const evidence: string[] = [];
    if (effectiveInp !== undefined) evidence.push(`Field p75 INP: ${effectiveInp} ms (Pass ≤ 200 ms)`);
    if (lab.tbtMs !== undefined) evidence.push(`Lab Total Blocking Time (TBT): ${lab.tbtMs} ms`);
    if (lab.mainThreadWorkMs !== undefined) evidence.push(`Main-thread work: ${lab.mainThreadWorkMs} ms`);
    if (lab.bootupTimeMs !== undefined) evidence.push(`JavaScript execution / bootup time: ${lab.bootupTimeMs} ms`);
    if (lab.longTasks.length > 0) {
      evidence.push(`${lab.longTasks.length} long task(s) detected (longest: ${Math.max(...lab.longTasks.map((t) => t.durationMs))} ms)`);
    }
    if (lab3pBlockingMs > 0 && lab.thirdPartySummary) {
      const topVendors = lab.thirdPartySummary
        .filter((v) => v.blockingTimeMs > 0)
        .slice(0, 3)
        .map((v) => `${v.entity} (${v.blockingTimeMs}ms)`)
        .join(", ");
      evidence.push(`Third-party main-thread blocking: ${lab3pBlockingMs} ms total${topVendors ? ` — ${topVendors}` : ""}`);
    }
    if (nextjs.scripts.thirdParties.length > 0) {
      evidence.push(
        `${nextjs.scripts.thirdParties.length} third-party scripts in HTML: ${nextjs.scripts.thirdParties.map((s) => s.name).join(", ")}`,
      );
    }

    findings.push({
      id: "inp-main-thread-3p",
      title:
        highRisk3p.length > 0
          ? "Main-Thread Contention & Third-Party Scripts Driving High INP"
          : "Long Hydration / Event Handler Tasks Degrading INP",
      category: highRisk3p.length >= 2 ? "Third-Party" : "INP",
      severity: (effectiveInp ?? 0) > 350 || (lab.tbtMs ?? 0) > 600 ? "critical" : "high",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom:
        effectiveInp !== undefined
          ? `Real users experience ${effectiveInp} ms interaction delay at p75 (failing the 200 ms INP threshold).`
          : `Heavy main-thread execution (${lab.tbtMs ?? "elevated"} ms TBT / ${highRisk3p.length} high-INP third-party scripts) creates input delay during hydration and clicks.`,
      evidence,
      rootCause:
        "Synchronous third-party tag execution (GTM/chat/pixels) combined with large React hydration commits monopolizes the main thread for >50 ms bursts, delaying input processing and next paint.",
      nextJsFix:
        "Defer marketing/chat scripts with `next/script` `strategy=\"lazyOnload\"` or interaction-triggered loading (click-to-load chat facade), offload tags via server-side GTM / Partytown where feasible, and break up heavy React interaction handlers using `startTransition` or `scheduler.yield()`.",
      codeHint: `<Script src="https://www.googletagmanager.com/gtm.js?id=GTM-XXX" strategy="lazyOnload" />\n// Inside heavy click handler:\nawait scheduler.yield?.();`,
      estimatedHours: "8–14 hrs",
      expectedGain: effectiveInp ? `-${Math.round(effectiveInp * 0.35)} to -${Math.round(effectiveInp * 0.5)} ms p75 INP` : "-30% to -50% TBT / input delay",
    });
  }

  // 3. __NEXT_DATA__ or RSC Flight Payload Bloat (Hydration & Element Render Delay)
  const payloadKb = Math.max(nextjs.payloads.nextDataKb, nextjs.payloads.rscFlightKb);
  if (payloadKb > 100 || (lab.unusedJsKb !== undefined && lab.unusedJsKb > 180)) {
    const isPages = nextjs.payloads.nextDataKb >= nextjs.payloads.rscFlightKb;
    const impact = payloadKb > 250 || (lab.unusedJsKb ?? 0) > 350 ? 9 : 7;
    const confidence = 9;
    const effort = 5;
    const evidence: string[] = [];
    if (nextjs.payloads.nextDataKb > 0) evidence.push(`#__NEXT_DATA__ serialized JSON: ${nextjs.payloads.nextDataKb} KB (Next.js warning threshold: 128 KB)`);
    if (nextjs.payloads.rscFlightKb > 0) evidence.push(`App Router __next_f RSC flight stream: ${nextjs.payloads.rscFlightKb} KB across ${nextjs.payloads.rscChunkCount} chunks`);
    if (lab.totalJsKb !== undefined) evidence.push(`Total transferred JS: ${lab.totalJsKb} KB (Unused JS: ${lab.unusedJsKb ?? 0} KB)`);
    if (nextjs.payloads.sampledNextJsChunksKb > 0) evidence.push(`Sampled /_next/static chunks: ${nextjs.payloads.sampledNextJsChunksKb} KB (${nextjs.payloads.nextJsChunkCount} files)`);

    findings.push({
      id: "nextjs-hydration-payload-bloat",
      title: isPages
        ? "Oversized __NEXT_DATA__ Payload & Client JS Bundle"
        : "Oversized RSC Flight Serialization & Client Bundle Bloat",
      category: "Hydration / Payload",
      severity: payloadKb > 250 || (lab.unusedJsKb ?? 0) > 350 ? "critical" : "high",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: `HTML carries ${payloadKb} KB of serialized props/RSC data${lab.unusedJsKb ? ` alongside ${lab.unusedJsKb} KB of unused client JavaScript` : ""}, inflating HTML download, parse time, and hydration cost.`,
      evidence,
      rootCause: isPages
        ? "`getStaticProps` / `getServerSideProps` passes entire unpruned CMS/database objects to the page, and heavy below-the-fold libraries are bundled in the initial chunk."
        : "Top-level `'use client'` boundaries force large prop trees and non-critical components (charts, modals, carousels, icon packs) into the RSC serialization stream and client bundle.",
      nextJsFix: isPages
        ? "Project/pick only rendered fields before returning `props`, audit with `@next/bundle-analyzer`, and lazy-load below-the-fold widgets via `next/dynamic({ ssr: false })`."
        : "Push `'use client'` leaves down to interactive primitives only, pass minimal scalar props across the Server→Client boundary, and dynamically import heavy client widgets.",
      codeHint: `const HeavyModal = dynamic(() => import('./HeavyModal'), { ssr: false });\n// Pick only needed fields before crossing Server -> Client boundary`,
      estimatedHours: "8–16 hrs",
      expectedGain: `-${Math.round(payloadKb * 0.5)} KB HTML/hydration payload & faster INP/LCP`,
    });
  }

  // 4. LCP Image Discovery / Prioritization (Resource Load Delay)
  const hasLcpImageIssue =
    nextjs.images.lazyLoadedHeroCandidates > 0 ||
    (nextjs.images.totalImages > 0 && !nextjs.images.hasFetchPriorityHigh && !nextjs.images.hasImagePreload && ((effectiveLcp ?? 0) > 2500 || lcpSubparts.dominantPart === "resource-load-delay"));

  if (hasLcpImageIssue) {
    const impact = (effectiveLcp ?? 0) > 3000 ? 9 : 7;
    const confidence = nextjs.images.lazyLoadedHeroCandidates > 0 ? 10 : 8;
    const effort = 2; // Quick win!
    const evidence: string[] = [];
    if (nextjs.images.lazyLoadedHeroCandidates > 0) {
      evidence.push(`${nextjs.images.lazyLoadedHeroCandidates} of the first 6 images have loading="lazy" (anti-pattern for above-the-fold LCP).`);
    }
    if (!nextjs.images.hasFetchPriorityHigh) {
      evidence.push(`No hero <img> declares fetchpriority="high".`);
    }
    if (!nextjs.images.hasImagePreload) {
      evidence.push(`No <link rel="preload" as="image"> found in <head>.`);
    }
    if (lcpSubparts.resourceLoadDelayMs > 0) {
      evidence.push(`LCP Resource Load Delay: ${lcpSubparts.resourceLoadDelayMs} ms (${lcpSubparts.source}).`);
    }
    if (nextjs.images.totalImages > 0 && nextjs.images.usesNextImageCount === 0) {
      evidence.push(`0/${nextjs.images.totalImages} images use Next.js image optimization (/_next/image).`);
    }

    findings.push({
      id: "lcp-image-priority",
      title: "Above-the-Fold LCP Image Delayed (Missing Priority / Lazy-Loaded)",
      category: "LCP",
      severity: nextjs.images.lazyLoadedHeroCandidates > 0 || (effectiveLcp ?? 0) > 3500 ? "critical" : "high",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: `Browser discovers and fetches the hero/LCP image too late in the waterfall${effectiveLcp ? ` (LCP: ${(effectiveLcp / 1000).toFixed(2)}s)` : ""}.`,
      evidence,
      rootCause:
        "Above-the-fold hero images are marked `loading=\"lazy\"` or rendered via client-side JS/CSS without `priority` / `fetchPriority=\"high\"`, stalling download until layout & JS hydration finish.",
      nextJsFix:
        "Use `next/image` with `preload` / `priority` and `fetchPriority=\"high\"` (never `loading=\"lazy\"`) on the hero LCP image, set accurate `sizes` attribute, and serve AVIF/WebP.",
      codeHint: `<Image\n  src={hero.url}\n  alt={hero.alt}\n  width={1200}\n  height={675}\n  priority\n  fetchPriority="high"\n  sizes="(max-width: 768px) 100vw, 1200px"\n/>`,
      estimatedHours: "2–4 hrs",
      expectedGain: `-400 to -1,200 ms LCP (high-confidence quick win)`,
    });
  }

  // 5. Render-Blocking Scripts & External Google Fonts / Stylesheets
  const labRenderBlockingCount = lab.renderBlockingResources?.length ?? 0;
  const labRenderBlockingMs = (lab.renderBlockingResources || []).reduce((sum, r) => sum + r.wastedMs, 0);
  if (
    nextjs.scripts.renderBlockingHead > 0 ||
    nextjs.fonts.externalGoogleFontsLinks > 0 ||
    nextjs.stylesheets.renderBlockingHead > 3 ||
    labRenderBlockingMs > 200
  ) {
    const impact = nextjs.scripts.renderBlockingHead > 0 || labRenderBlockingMs > 400 ? 8 : 6;
    const confidence = 9;
    const effort = 2;
    const evidence: string[] = [];
    if (nextjs.scripts.renderBlockingHead > 0) {
      evidence.push(`${nextjs.scripts.renderBlockingHead} synchronous render-blocking <script> tag(s) in <head>.`);
    }
    if (labRenderBlockingCount > 0) {
      evidence.push(`Lighthouse flagged ${labRenderBlockingCount} render-blocking resource(s) (~${labRenderBlockingMs} ms blocking impact).`);
    }
    if (nextjs.fonts.externalGoogleFontsLinks > 0) {
      evidence.push(`${nextjs.fonts.externalGoogleFontsLinks} external Google Fonts stylesheet link(s) instead of self-hosted next/font.`);
    }
    if (nextjs.stylesheets.renderBlockingHead > 3) {
      evidence.push(`${nextjs.stylesheets.renderBlockingHead} render-blocking stylesheets in <head>.`);
    }

    findings.push({
      id: "render-blocking-head-fonts",
      title:
        nextjs.fonts.externalGoogleFontsLinks > 0
          ? "External Google Fonts & Render-Blocking Head Assets"
          : "Render-Blocking Scripts / Stylesheets in <head>",
      category: "Images & Fonts",
      severity: nextjs.scripts.renderBlockingHead > 0 ? "high" : "medium",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: "First Contentful Paint and LCP element render are stalled while the browser fetches blocking head assets and third-party font stylesheets.",
      evidence,
      rootCause:
        "Synchronous `<script>` tags in `<head>` halt HTML parsing, while external `fonts.googleapis.com` links force extra DNS/TLS round-trips and cause font-swap layout shifts (CLS).",
      nextJsFix:
        "Migrate fonts to `next/font/google` (automatic self-hosting + zero-CLS `size-adjust` fallback metrics) and replace blocking `<head>` scripts with `next/script` (`afterInteractive` or `lazyOnload`).",
      codeHint: `import { Inter } from 'next/font/google';\nconst inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });`,
      estimatedHours: "2–4 hrs",
      expectedGain: "-200 to -600 ms FCP/LCP & eliminates font-swap CLS",
    });
  }

  // 6. CLS / Layout Shift Risk
  if ((effectiveCls !== undefined && effectiveCls > 0.1) || nextjs.images.missingDimensionsCount >= 3 || (lab.clsCulprits && lab.clsCulprits.some((c) => c.score >= 0.05))) {
    const impact = (effectiveCls ?? 0) > 0.25 ? 9 : 7;
    const confidence = effectiveCls !== undefined && effectiveCls > 0.1 ? 9 : 7;
    const effort = 3;
    const evidence: string[] = [];
    if (effectiveCls !== undefined) evidence.push(`CLS: ${effectiveCls} (Good threshold ≤ 0.10)`);
    if (lab.clsCulprits && lab.clsCulprits.length > 0) {
      const topCls = lab.clsCulprits[0];
      evidence.push(`Top Lighthouse shift culprit (score ${topCls.score}): ${topCls.snippet.slice(0, 100)}`);
    }
    if (nextjs.images.missingDimensionsCount > 0) {
      evidence.push(`${nextjs.images.missingDimensionsCount}/${nextjs.images.totalImages} <img> elements lack explicit width/height or aspect-ratio reservation.`);
    }
    if (nextjs.fonts.externalGoogleFontsLinks > 0) {
      evidence.push("External webfont stylesheet without automatic `next/font` metric overrides.");
    }

    findings.push({
      id: "cls-layout-stability",
      title: "Cumulative Layout Shift (CLS) From Unsized Media / Late Injections",
      category: "CLS",
      severity: (effectiveCls ?? 0) > 0.25 ? "critical" : "high",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom:
        effectiveCls !== undefined
          ? `Page shifts visibly during load (CLS ${effectiveCls} vs ≤ 0.10 target), hurting UX and Search Console CWV status.`
          : `${nextjs.images.missingDimensionsCount} images render without reserved dimensions, creating layout shift risk on slower connections.`,
      evidence,
      rootCause:
        "Images, announcement banners, cookie bars, or client-hydrated widgets mount without fixed container dimensions or CSS `aspect-ratio`, pushing content downward after first paint.",
      nextJsFix:
        "Enforce explicit `width`/`height` or `aspect-[w/h]` wrappers on all images and dynamic banners, reserve skeleton heights for Suspense/client widgets, and switch web fonts to `next/font`.",
      codeHint: `<div className="relative aspect-[16/9] w-full overflow-hidden">\n  <Image src={img} alt="..." fill className="object-cover" />\n</div>`,
      estimatedHours: "3–6 hrs",
      expectedGain: "Bring p75 CLS cleanly under 0.05",
    });
  }

  // 7. DOM Size Bloat (if Lighthouse reports > 1500 nodes)
  if (lab.domNodes !== undefined && lab.domNodes > 1500) {
    const impact = lab.domNodes > 3000 ? 8 : 6;
    const confidence = 8;
    const effort = 6;
    findings.push({
      id: "excessive-dom-size",
      title: "Excessive DOM Tree Size Slowing Style Recalc & INP",
      category: "INP",
      severity: lab.domNodes > 3000 ? "high" : "medium",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: `Page mounts ${lab.domNodes.toLocaleString()} DOM nodes (recommended < 1,500), increasing memory and layout/paint cost on every interaction.`,
      evidence: [
        `Lighthouse DOM size: ${lab.domNodes.toLocaleString()} elements`,
        "Large DOM trees amplify React reconciliation and browser style recalculation during INP presentation delay.",
      ],
      rootCause:
        "Rendering full navigation mega-menus, hidden mobile/desktop duplicate DOM trees, or unvirtualized product/comment lists in initial SSR HTML.",
      nextJsFix:
        "Apply CSS `content-visibility: auto` to below-the-fold sections, virtualize long lists (`@tanstack/react-virtual`), and avoid rendering hidden mega-menu trees until hover/click.",
      codeHint: `.below-fold-section {\n  content-visibility: auto;\n  contain-intrinsic-size: 1px 600px;\n}`,
      estimatedHours: "6–10 hrs",
      expectedGain: "-25% to -40% presentation delay on interactions",
    });
  }

  // 8. Oversized / Unoptimized Image Delivery (LCP Resource Load Duration)
  const totalImgWastedKb = (lab.imageOpportunities || []).reduce((sum, op) => sum + op.wastedKb, 0);
  if (totalImgWastedKb >= 100 || (lcpSubparts.dominantPart === "resource-load-duration" && lcpSubparts.resourceLoadDurationMs > 600)) {
    const impact = totalImgWastedKb >= 400 || lcpSubparts.resourceLoadDurationMs > 1000 ? 8 : 6;
    const confidence = 9;
    const effort = 3;
    const evidence: string[] = [];
    if (totalImgWastedKb > 0 && lab.imageOpportunities) {
      for (const op of lab.imageOpportunities.slice(0, 3)) {
        evidence.push(`${op.label}: ~${op.wastedKb} KB potential savings across ${op.itemCount} asset(s)`);
      }
    }
    if (lcpSubparts.resourceLoadDurationMs > 0) {
      evidence.push(`LCP Resource Load Duration: ${lcpSubparts.resourceLoadDurationMs} ms (${lcpSubparts.source})`);
    }
    findings.push({
      id: "image-delivery-duration",
      title: "Oversized / Unoptimized Images Inflating Resource Load Duration",
      category: "Images & Fonts",
      severity: totalImgWastedKb >= 400 ? "high" : "medium",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: `Heavy image transfers (~${Math.round(totalImgWastedKb)} KB wasted) slow down LCP download duration and mobile bandwidth.`,
      evidence,
      rootCause:
        "Images are served without responsive `sizes` constraints, modern AVIF/WebP compression, or Next.js image optimization, forcing mobile users to download desktop-sized payloads.",
      nextJsFix:
        "Enable `formats: ['image/avif', 'image/webp']` in `next.config`, route hero and product cards through `next/image` with exact `sizes` attributes, and compress source assets.",
      codeHint: `// next.config.ts\nimages: {\n  formats: ['image/avif', 'image/webp'],\n  deviceSizes: [640, 750, 828, 1080, 1200, 1920],\n}`,
      estimatedHours: "3–5 hrs",
      expectedGain: `-${Math.round(totalImgWastedKb)} KB transfer & faster LCP download`,
    });
  }

  // 9. Missing Compression / Unminified Assets
  const missingHtmlCompression = nextjs.reachable && !nextjs.contentEncoding && nextjs.htmlSizeKb > 20;
  const totalCompressMinKb = (lab.uncompressedKb ?? 0) + (lab.unminifiedKb ?? 0);
  if (missingHtmlCompression || totalCompressMinKb >= 50) {
    const impact = missingHtmlCompression || totalCompressMinKb >= 150 ? 7 : 5;
    const confidence = 10;
    const effort = 2;
    const evidence: string[] = [];
    if (missingHtmlCompression) {
      evidence.push(`HTML document (${nextjs.htmlSizeKb} KB) returned without Brotli (br) or Gzip content-encoding.`);
    }
    if (lab.uncompressedKb && lab.uncompressedKb > 0) {
      evidence.push(`Lighthouse text compression savings: ~${lab.uncompressedKb} KB across text assets.`);
    }
    if (lab.unminifiedKb && lab.unminifiedKb > 0) {
      evidence.push(`Unminified JS/CSS overhead: ~${lab.unminifiedKb} KB.`);
    }
    findings.push({
      id: "compression-minification",
      title: "Uncompressed or Unminified Text Payloads",
      category: "Caching / Next.js",
      severity: missingHtmlCompression || totalCompressMinKb >= 150 ? "high" : "medium",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: "HTML, JSON, or static bundles are transferring uncompressed or unminified bytes over mobile links.",
      evidence,
      rootCause:
        "Reverse proxy / CDN is not applying Brotli (`br`) compression, `compress: false` is set in `next.config`, or third-party scripts are served unminified.",
      nextJsFix:
        "Enable Brotli (`br`) + Gzip at your CDN/edge proxy (or keep `compress: true` in `next.config`) and ensure production bundles are minified.",
      codeHint: `// next.config.ts\nconst nextConfig = {\n  compress: true,\n};`,
      estimatedHours: "1–2 hrs",
      expectedGain:
        totalCompressMinKb > 0
          ? `-${Math.round(totalCompressMinKb)} KB transfer & faster FCP/LCP`
          : "60–75% smaller HTML transfer size",
    });
  }

  // 10. Duplicated & Legacy JavaScript Bundle Bloat
  const dupLegacyKb = (lab.duplicatedJsKb ?? 0) + (lab.legacyJsKb ?? 0);
  if (dupLegacyKb >= 40) {
    const impact = dupLegacyKb >= 120 ? 7 : 5;
    const confidence = 9;
    const effort = 4;
    const evidence: string[] = [];
    if (lab.duplicatedJsKb && lab.duplicatedJsKb > 0) {
      evidence.push(`Duplicated JavaScript modules across bundles: ~${lab.duplicatedJsKb} KB wasted.`);
    }
    if (lab.legacyJsKb && lab.legacyJsKb > 0) {
      evidence.push(`Legacy ES5/polyfill JavaScript shipped to modern browsers: ~${lab.legacyJsKb} KB wasted.`);
    }
    findings.push({
      id: "duplicated-legacy-js",
      title: "Duplicated Modules & Legacy Polyfills in Client Bundles",
      category: "Hydration / Payload",
      severity: dupLegacyKb >= 120 ? "high" : "medium",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: `Client bundles ship ~${Math.round(dupLegacyKb)} KB of duplicated dependencies or legacy polyfills, inflating parse/compile and hydration time.`,
      evidence,
      rootCause:
        "Multiple semver versions of utility/UI libraries (date-fns, lodash, icons) are bundled concurrently, or an outdated `browserslist` forces Babel/SWC to emit unnecessary polyfills.",
      nextJsFix:
        "Inspect duplicates with `@next/bundle-analyzer`, dedupe lockfile versions, configure `experimental.optimizePackageImports` in `next.config`, and target modern browsers in `browserslist`.",
      codeHint: `// next.config.ts\nexperimental: {\n  optimizePackageImports: ['lucide-react', 'date-fns', 'lodash-es'],\n}`,
      estimatedHours: "3–6 hrs",
      expectedGain: `-${Math.round(dupLegacyKb)} KB client JS & faster hydration`,
    });
  }

  // 11. Webfont Display Blocking / FOIT
  if (lab.fontDisplayIssues && lab.fontDisplayIssues.length > 0) {
    const maxFontMs = Math.max(...lab.fontDisplayIssues.map((f) => f.wastedMs));
    const impact = maxFontMs >= 200 ? 6 : 5;
    const confidence = 9;
    const effort = 2;
    findings.push({
      id: "font-display-foit",
      title: "Webfonts Blocking Text Paint (Missing font-display: swap)",
      category: "Images & Fonts",
      severity: "medium",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: `${lab.fontDisplayIssues.length} webfont file(s) hide text during download (FOIT), delaying FCP and text-based LCP.`,
      evidence: lab.fontDisplayIssues
        .slice(0, 3)
        .map((f) => `${f.url} (~${f.wastedMs} ms text block)`),
      rootCause:
        "Custom `@font-face` declarations omit `font-display: swap` or `optional`, causing browsers to render invisible fallback text until font files finish downloading.",
      nextJsFix:
        "Load fonts via `next/font/google` or `next/font/local` with `display: 'swap'` (or `'optional'`) so Next.js automatically generates size-adjusted fallback metrics with zero CLS.",
      codeHint: `import localFont from 'next/font/local';\nconst brand = localFont({ src: './brand.woff2', display: 'swap' });`,
      estimatedHours: "1–3 hrs",
      expectedGain: "Eliminates invisible text flash & stabilizes CLS",
    });
  }

  // 12. BFCache Blockers
  if (lab.bfcacheFailureReasons && lab.bfcacheFailureReasons.length > 0) {
    const bfPct = field.navigationTypes?.backForwardCache;
    const impact = bfPct !== undefined && bfPct === 0 ? 6 : 4;
    const confidence = 9;
    const effort = 3;
    findings.push({
      id: "bfcache-blocked",
      title: "Back/Forward Cache (bfcache) Blocked on Navigation",
      category: "Caching / Next.js",
      severity: "medium",
      impact,
      confidence,
      effort,
      priorityScore: computePriority(impact, confidence, effort),
      symptom: `Browser cannot restore this page instantly from bfcache on Back/Forward navigation${
        bfPct !== undefined ? ` (CrUX bfcache restore rate: ${bfPct}%)` : ""
      }.`,
      evidence: lab.bfcacheFailureReasons
        .slice(0, 3)
        .map((r) => `${r.failureType}: ${r.reason}`),
      rootCause:
        "Pages sending `Cache-Control: no-store`, attaching `unload` event listeners, or keeping open WebSockets/locks during pagehide are disqualified from Chrome bfcache.",
      nextJsFix:
        "Avoid `Cache-Control: no-store` on public/marketing pages (use `no-cache` or `private, max-age=0` if revalidation is needed), replace `unload` listeners with `pagehide`, and close WebSockets on `pagehide`.",
      estimatedHours: "2–4 hrs",
      expectedGain: "Instant (~0ms) LCP on repeat Back/Forward visits",
    });
  }

  // Sort descending by ICE priorityScore
  findings.sort((a, b) => b.priorityScore - a.priorityScore);
  return findings;
}

export function buildAuditChecklist(
  field: FieldData,
  lab: LabData,
  nextjs: NextjsInspection,
  lcpSubparts: LcpSubparts,
  findings: Finding[],
): ChecklistStage[] {
  const effectiveTtfb = field.ttfb?.p75 ?? lab.ttfbMs ?? nextjs.measuredTtfbMs;

  // 1. Field
  const fieldStage: ChecklistStage = !field.available
    ? {
        id: "field",
        label: "Field",
        status: "manual",
        summary: "No CrUX 28-day field data (add Google API key or check Search Console CWV).",
      }
    : field.overallPass === true
      ? {
          id: "field",
          label: "Field",
          status: "pass",
          summary: `Passing 28-day CrUX CWV (${field.source}).`,
        }
      : {
          id: "field",
          label: "Field",
          status: "fail",
          summary: `Failing 28-day CrUX CWV (${[
            field.lcp?.rating !== "good" && field.lcp ? `LCP ${field.lcp.p75}ms` : null,
            field.inp?.rating !== "good" && field.inp ? `INP ${field.inp.p75}ms` : null,
            field.cls?.rating !== "good" && field.cls ? `CLS ${field.cls.p75}` : null,
          ]
            .filter(Boolean)
            .join(", ") || "check metrics"}).`,
        };

  // 2. Lab
  const labStage: ChecklistStage = !lab.available
    ? {
        id: "lab",
        label: "Lab",
        status: "manual",
        summary: "Lighthouse synthetic run skipped or unavailable.",
      }
    : (lab.performanceScore ?? 100) >= 85 && (lab.tbtMs ?? 0) <= 200
      ? {
          id: "lab",
          label: "Lab",
          status: "pass",
          summary: `Lighthouse ${lab.performanceScore ?? "—"}/100 · TBT ${lab.tbtMs ?? 0}ms.`,
        }
      : (lab.performanceScore ?? 0) < 55 || (lab.tbtMs ?? 0) > 600
        ? {
            id: "lab",
            label: "Lab",
            status: "fail",
            summary: `Lighthouse ${lab.performanceScore ?? "—"}/100 · TBT ${lab.tbtMs ?? 0}ms.`,
          }
        : {
            id: "lab",
            label: "Lab",
            status: "warn",
            summary: `Lighthouse ${lab.performanceScore ?? "—"}/100 · TBT ${lab.tbtMs ?? 0}ms.`,
          };

  // 3. Network
  const hasCompressionGap = (nextjs.reachable && !nextjs.contentEncoding && nextjs.htmlSizeKb > 20) || (lab.uncompressedKb ?? 0) >= 50;
  const networkBad =
    nextjs.redirectCount > 1 ||
    hasCompressionGap ||
    (lab.criticalChain?.longestChainMs ?? 0) > 2500 ||
    (lab.renderBlockingResources?.reduce((s, r) => s + r.wastedMs, 0) ?? 0) > 400;
  const networkWarn =
    nextjs.redirectCount === 1 ||
    (lab.preconnectOpportunities?.length ?? 0) > 0 ||
    (lab.renderBlockingResources?.length ?? 0) > 0;
  const networkStage: ChecklistStage = {
    id: "network",
    label: "Network",
    status: networkBad ? "fail" : networkWarn ? "warn" : "pass",
    summary: [
      lab.primaryProtocol ? lab.primaryProtocol.toUpperCase() : null,
      lab.totalRequests ? `${lab.totalRequests} reqs` : null,
      lab.criticalChain ? `chain ${lab.criticalChain.longestChainMs}ms` : null,
      nextjs.redirectCount > 0 ? `${nextjs.redirectCount} redirect(s)` : null,
      hasCompressionGap ? "missing compression" : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Clean HTTP transport & chain.",
  };

  // 4. Bundle
  const payloadKb = Math.max(nextjs.payloads.nextDataKb, nextjs.payloads.rscFlightKb);
  const dupLegKb = (lab.duplicatedJsKb ?? 0) + (lab.legacyJsKb ?? 0);
  const bundleFail = payloadKb > 200 || (lab.unusedJsKb ?? 0) > 300 || dupLegKb >= 100;
  const bundleWarn = payloadKb > 100 || (lab.unusedJsKb ?? 0) > 150 || dupLegKb >= 40;
  const bundleStage: ChecklistStage = {
    id: "bundle",
    label: "Bundle",
    status: bundleFail ? "fail" : bundleWarn ? "warn" : "pass",
    summary: [
      payloadKb > 0 ? `hydration ${payloadKb} KB` : null,
      lab.totalJsKb ? `JS ${lab.totalJsKb} KB` : null,
      lab.unusedJsKb ? `${lab.unusedJsKb} KB unused` : null,
      dupLegKb > 0 ? `${Math.round(dupLegKb)} KB dup/legacy` : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Lean client JS & hydration payloads.",
  };

  // 5. Render
  const renderFail =
    nextjs.images.lazyLoadedHeroCandidates > 0 ||
    (field.cls?.p75 ?? lab.cls ?? 0) > 0.25 ||
    (lab.domNodes ?? 0) > 2500 ||
    lcpSubparts.elementRenderDelayMs > 1200;
  const renderWarn =
    (field.cls?.p75 ?? lab.cls ?? 0) > 0.1 ||
    (lab.fontDisplayIssues?.length ?? 0) > 0 ||
    (lab.domNodes ?? 0) > 1500 ||
    (!nextjs.images.hasFetchPriorityHigh && nextjs.images.totalImages > 0);
  const renderStage: ChecklistStage = {
    id: "render",
    label: "Render",
    status: renderFail ? "fail" : renderWarn ? "warn" : "pass",
    summary: [
      `LCP dominant: ${lcpSubparts.dominantPart}`,
      nextjs.images.lazyLoadedHeroCandidates > 0 ? `${nextjs.images.lazyLoadedHeroCandidates} lazy hero` : null,
      lab.clsCulprits?.length ? `${lab.clsCulprits.length} CLS culprit(s)` : null,
      lab.fontDisplayIssues?.length ? `${lab.fontDisplayIssues.length} FOIT font(s)` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };

  // 6. Server
  const serverFail = effectiveTtfb > 1400 || (nextjs.cacheHeaders.isDynamicBypass && effectiveTtfb > 800);
  const serverWarn =
    effectiveTtfb > 800 ||
    nextjs.cacheHeaders.isDynamicBypass ||
    Boolean(nextjs.cacheHeaders.hasSetCookie) ||
    Boolean(lab.bfcacheFailureReasons?.length);
  const serverStage: ChecklistStage = {
    id: "server",
    label: "Server",
    status: serverFail ? "fail" : serverWarn ? "warn" : "pass",
    summary: [
      `TTFB ${Math.round(effectiveTtfb)}ms`,
      nextjs.cacheHeaders.xVercelCache || nextjs.cacheHeaders.xNextjsCache || (nextjs.cacheHeaders.isDynamicBypass ? "BYPASS" : "edge"),
      nextjs.cacheHeaders.hasSetCookie ? "Set-Cookie" : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };

  // 7. Data (Backend queries / traces — requires source or APM/Vercel traces)
  const hasServerFinding = findings.some((f) => f.id === "ttfb-cache-bypass");
  const dataStage: ChecklistStage = {
    id: "data",
    label: "Data",
    status: hasServerFinding ? "warn" : "manual",
    summary: hasServerFinding
      ? "High TTFB/bypass detected — inspect server fetch waterfalls, DB N+1 & Vercel/OTel traces."
      : "Requires source/APM access to verify DB indexes, N+1 queries & server fetch parallelism.",
  };

  return [fieldStage, labStage, networkStage, bundleStage, renderStage, serverStage, dataStage];
}

export function computeBottleneckTriage(
  field: FieldData,
  lab: LabData,
  nextjs: NextjsInspection,
  lcpSubparts: LcpSubparts,
): BottleneckTriage {
  const backendSignals: string[] = [];
  const frontendSignals: string[] = [];
  let backendScore = 0;
  let frontendScore = 0;

  const effectiveTtfb = field.ttfb?.p75 ?? lab.ttfbMs ?? nextjs.measuredTtfbMs;
  const effectiveInp = field.inp?.p75;
  const effectiveCls = field.cls?.p75 ?? lab.cls;
  const ttfbShare = lcpSubparts.totalMs > 0 ? lcpSubparts.ttfbMs / lcpSubparts.totalMs : 0;

  // Backend / Server & Caching signals
  if (effectiveTtfb > 1400) {
    backendScore += 45;
    backendSignals.push(`Poor TTFB (${effectiveTtfb} ms vs ≤ 800 ms target)`);
  } else if (effectiveTtfb > 800) {
    backendScore += 28;
    backendSignals.push(`Elevated TTFB (${effectiveTtfb} ms vs ≤ 800 ms target)`);
  }

  if (nextjs.cacheHeaders.isDynamicBypass) {
    backendScore += 22;
    backendSignals.push(
      `Dynamic SSR / edge cache bypass (${nextjs.cacheHeaders.xVercelCache || nextjs.cacheHeaders.xNextjsCache || nextjs.cacheHeaders.cacheControl || "uncached"})`,
    );
  }
  if (nextjs.cacheHeaders.hasSetCookie) {
    backendScore += 14;
    backendSignals.push("Set-Cookie header on HTML response blocks shared CDN caching");
  }
  if (nextjs.redirectCount > 0) {
    backendScore += 10 * Math.min(2, nextjs.redirectCount);
    backendSignals.push(`${nextjs.redirectCount} HTTP redirect(s) delaying HTML first byte`);
  }
  if (lcpSubparts.dominantPart === "ttfb" || ttfbShare >= 0.4) {
    backendScore += 18;
    backendSignals.push(`TTFB consumes ${Math.round(ttfbShare * 100)}% of total LCP budget`);
  }

  // Frontend / Client & Rendering signals
  if (effectiveInp !== undefined && effectiveInp > 200) {
    frontendScore += effectiveInp > 500 ? 40 : 28;
    frontendSignals.push(`Failing field p75 INP (${effectiveInp} ms vs ≤ 200 ms target)`);
  } else if (lab.tbtMs !== undefined && lab.tbtMs > 250) {
    frontendScore += lab.tbtMs > 600 ? 32 : 20;
    frontendSignals.push(`High lab Total Blocking Time (${lab.tbtMs} ms)`);
  }

  const lab3pBlockingMs = (lab.thirdPartySummary || []).reduce((s, v) => s + v.blockingTimeMs, 0);
  if (lab3pBlockingMs > 150) {
    frontendScore += 22;
    frontendSignals.push(`Third-party scripts add ${lab3pBlockingMs} ms main-thread blocking`);
  } else if (nextjs.scripts.thirdParties.filter((t) => t.inpRisk === "high").length >= 2) {
    frontendScore += 14;
    frontendSignals.push(
      `${nextjs.scripts.thirdParties.filter((t) => t.inpRisk === "high").length} high-INP-risk third-party scripts in HTML`,
    );
  }

  const payloadKb = Math.max(nextjs.payloads.nextDataKb, nextjs.payloads.rscFlightKb);
  if (payloadKb > 128) {
    frontendScore += 18;
    frontendSignals.push(`Heavy serialized hydration payload (${payloadKb} KB)`);
  }
  if (lab.unusedJsKb !== undefined && lab.unusedJsKb > 180) {
    frontendScore += 14;
    frontendSignals.push(`${lab.unusedJsKb} KB of unused client JavaScript`);
  }
  if (lcpSubparts.dominantPart === "element-render-delay" || lcpSubparts.dominantPart === "resource-load-delay") {
    frontendScore += 18;
    frontendSignals.push(
      `LCP dominated by ${lcpSubparts.dominantPart === "element-render-delay" ? "Element Render Delay" : "Resource Load Delay"}`,
    );
  }
  if (effectiveCls !== undefined && effectiveCls > 0.1) {
    frontendScore += 16;
    frontendSignals.push(`Layout instability (CLS ${effectiveCls} vs ≤ 0.10)`);
  }
  if (nextjs.images.lazyLoadedHeroCandidates > 0) {
    frontendScore += 12;
    frontendSignals.push(`${nextjs.images.lazyLoadedHeroCandidates} above-the-fold hero image(s) marked loading="lazy"`);
  }
  if (lab.domNodes !== undefined && lab.domNodes > 1500) {
    frontendScore += 10;
    frontendSignals.push(`Large DOM tree (${lab.domNodes.toLocaleString()} nodes)`);
  }

  backendScore = Math.min(100, backendScore);
  frontendScore = Math.min(100, frontendScore);

  let primaryOwner: BottleneckTriage["primaryOwner"];
  let headline: string;
  let summary: string;

  if (backendScore < 25 && frontendScore < 25) {
    primaryOwner = "healthy";
    headline = "No severe server or client bottleneck flagged";
    summary =
      "Both server response and client rendering signals sit within healthy bounds on this URL. Check revenue templates (product, collection, checkout) before concluding.";
  } else if (backendScore >= frontendScore + 15) {
    primaryOwner = "backend";
    headline = "Backend / Caching-Bound";
    summary =
      "Server latency, dynamic SSR cache bypass, or backend waterfalls dominate the wait time. Prioritize edge caching, Cache Components / ISR, and parallelizing server fetches before micro-optimizing client JS.";
  } else if (frontendScore >= backendScore + 15) {
    primaryOwner = "frontend";
    headline = "Frontend / Main-Thread-Bound";
    summary =
      "Server delivery is relatively quick; bottlenecks live in client JavaScript, third-party tag execution, hydration payloads, or late LCP image discovery. Prioritize client bundle trimming, script deferral, and LCP prioritization.";
  } else {
    primaryOwner = "both";
    headline = "Compound (Backend + Frontend)";
    summary =
      "Both slow origin delivery and heavy client-side execution are compounding Core Web Vitals failures. Start with quick-win caching and LCP image priority, then tackle main-thread INP/hydration cost.";
  }

  return {
    primaryOwner,
    headline,
    summary,
    backendScore,
    frontendScore,
    backendSignals,
    frontendSignals,
  };
}

export function detectFieldLabDiscrepancies(
  field: FieldData,
  lab: LabData,
  nextjs: NextjsInspection,
): FieldLabDiscrepancy[] {
  if (!field.available) return [];
  const items: FieldLabDiscrepancy[] = [];
  const fmtMsLocal = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`);

  // 1. Origin-level fallback vs single URL
  if (field.source === "crux-origin" || field.source === "psi-origin") {
    items.push({
      metric: "Scope",
      severity: "info",
      fieldDisplay: `Origin (${field.source})`,
      labDisplay: "Single URL",
      reason:
        "CrUX had insufficient traffic for this exact URL and fell back to the whole origin. Field metrics average all routes (including heavier product, search, or logged-in pages), while Lighthouse only tested this specific URL.",
    });
  }

  if (!lab.available) return items;

  // 2. LCP divergence
  if (field.lcp && lab.lcpMs !== undefined) {
    const diff = Math.abs(field.lcp.p75 - lab.lcpMs);
    const ratio = diff / Math.max(1, Math.min(field.lcp.p75, lab.lcpMs));
    if (diff >= 600 && ratio >= 0.35) {
      const fieldSlower = field.lcp.p75 > lab.lcpMs;
      items.push({
        metric: "LCP",
        severity: "warn",
        fieldDisplay: fmtMsLocal(field.lcp.p75),
        labDisplay: fmtMsLocal(lab.lcpMs),
        reason: fieldSlower
          ? "Real users see slower LCP than Lighthouse: likely driven by geographic distance to origin, cold CDN cache hits, logged-in cookie bypasses, or heavier real-world devices/networks."
          : "Lighthouse lab LCP is slower than real users: synthetic Moto G Power / Slow 4G throttling is stricter than your actual visitor mix, or real users benefit from warm browser caches and bfcache restores.",
      });
    }
  }

  // 3. INP vs TBT divergence
  if (field.inp && lab.tbtMs !== undefined) {
    const fieldFails = field.inp.p75 > 200;
    const labHighTbt = lab.tbtMs > 350;
    if (fieldFails && lab.tbtMs <= 150) {
      items.push({
        metric: "INP / TBT",
        severity: "warn",
        fieldDisplay: `${field.inp.p75}ms INP`,
        labDisplay: `${lab.tbtMs}ms TBT`,
        reason:
          "Field INP fails despite low lab TBT: Lighthouse only measures main-thread blocking during initial load, whereas real users hit slow click/filter/menu/checkout event handlers after the page settles.",
      });
    } else if (!fieldFails && labHighTbt) {
      items.push({
        metric: "INP / TBT",
        severity: "info",
        fieldDisplay: `${field.inp.p75}ms INP`,
        labDisplay: `${lab.tbtMs}ms TBT`,
        reason:
          "Lab TBT is high during hydration, but field INP still passes—most users are not clicking during initial JS bootup, though early-interaction risk remains on low-end mobile devices.",
      });
    }
  }

  // 4. CLS divergence
  if (field.cls && lab.cls !== undefined) {
    const fieldFails = field.cls.p75 > 0.1;
    const labFails = lab.cls > 0.1;
    if (fieldFails !== labFails) {
      items.push({
        metric: "CLS",
        severity: "warn",
        fieldDisplay: String(field.cls.p75),
        labDisplay: String(lab.cls),
        reason: fieldFails
          ? "Field CLS fails while lab passes: real-user shifts are happening below the fold during scroll, via cookie/promo banners, or after interactive state updates that a static Lighthouse load doesn't trigger."
          : "Lab CLS flags a shift that most real users don't hit at p75—often due to cached fonts/assets or viewport differences on repeat visits.",
      });
    }
  }

  // 5. TTFB divergence
  const labTtfb = lab.ttfbMs ?? nextjs.measuredTtfbMs;
  if (field.ttfb && labTtfb > 0) {
    const diff = Math.abs(field.ttfb.p75 - labTtfb);
    const ratio = diff / Math.max(1, Math.min(field.ttfb.p75, labTtfb));
    if (diff >= 400 && ratio >= 0.4) {
      items.push({
        metric: "TTFB",
        severity: "info",
        fieldDisplay: fmtMsLocal(field.ttfb.p75),
        labDisplay: fmtMsLocal(labTtfb),
        reason:
          field.ttfb.p75 > labTtfb
            ? "Real-user TTFB is slower than lab: check CDN regional coverage, cache miss ratios, redirect chains from ads/UTMs, or authenticated session cookies."
            : "Lab TTFB is slower than CrUX p75: the synthetic probe likely hit a cold serverless function or uncached edge POP.",
      });
    }
  }

  return items;
}

export function computeHealthAndGrade(
  field: FieldData,
  lab: LabData,
  nextjs: NextjsInspection,
  findings: Finding[],
): {
  healthScore: number;
  opportunityGrade: AuditResult["opportunityGrade"];
} {
  let score = 100;

  if (field.available) {
    if (field.lcp?.rating === "poor") score -= 28;
    else if (field.lcp?.rating === "needs-improvement") score -= 14;

    if (field.inp?.rating === "poor") score -= 30;
    else if (field.inp?.rating === "needs-improvement") score -= 15;

    if (field.cls?.rating === "poor") score -= 20;
    else if (field.cls?.rating === "needs-improvement") score -= 10;
  } else if (lab.available && lab.performanceScore !== undefined) {
    score = lab.performanceScore;
  } else {
    // Score from live Next.js findings
    for (const f of findings) {
      if (f.severity === "critical") score -= 22;
      else if (f.severity === "high") score -= 12;
      else score -= 6;
    }
  }

  score = Math.max(5, Math.min(100, Math.round(score)));

  // Consulting lead grade: Failing Next.js site = Grade A Prime Lead!
  const failingField = field.available && field.overallPass === false;
  const failingLab = lab.available && (lab.performanceScore ?? 100) < 65;
  const criticalCount = findings.filter((f) => f.severity === "critical").length;

  let opportunityGrade: AuditResult["opportunityGrade"];
  if (nextjs.isNextJs && (failingField || failingLab || criticalCount >= 2)) {
    opportunityGrade = "A (Prime Lead)";
  } else if (failingField || failingLab || (nextjs.isNextJs && findings.length >= 2)) {
    opportunityGrade = "B (Strong Lead)";
  } else if (findings.length >= 1 || score < 85) {
    opportunityGrade = "C (Moderate)";
  } else {
    opportunityGrade = "D (Healthy / Low Urgency)";
  }

  return { healthScore: score, opportunityGrade };
}
