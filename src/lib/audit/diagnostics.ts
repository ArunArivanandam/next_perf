import type {
  AuditResult,
  FieldData,
  Finding,
  LabData,
  LcpSubparts,
  NextjsInspection,
} from "./types";

function computePriority(impact: number, confidence: number, effort: number): number {
  return Math.round(((impact * confidence) / Math.max(1, effort)) * 10) / 10;
}

export function buildLcpSubparts(
  field: FieldData,
  lab: LabData,
  nextjs: NextjsInspection,
): LcpSubparts {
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

  const pairs: Array<[LcpSubparts["dominantPart"], number]> = [
    ["ttfb", ttfbMs],
    ["resource-load-delay", resourceLoadDelayMs],
    ["resource-load-duration", resourceLoadDurationMs],
    ["element-render-delay", elementRenderDelayMs],
  ];
  pairs.sort((a, b) => b[1] - a[1]);

  return {
    available: true,
    source: "estimated",
    totalMs: Math.round(totalMs),
    ttfbMs: Math.round(ttfbMs),
    resourceLoadDelayMs,
    resourceLoadDurationMs,
    elementRenderDelayMs,
    dominantPart: pairs[0][0],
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
    if (nextjs.cacheHeaders.cacheControl) evidence.push(`cache-control: ${nextjs.cacheHeaders.cacheControl}`);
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
  const hasInpProblem = (effectiveInp !== undefined && effectiveInp > 200) || (lab.tbtMs !== undefined && lab.tbtMs > 250);
  if (hasInpProblem || highRisk3p.length >= 2) {
    const impact = (effectiveInp ?? 0) > 350 || (lab.tbtMs ?? 0) > 600 ? 10 : 8;
    const confidence = effectiveInp !== undefined || lab.longTasks.length > 0 ? 9 : 7;
    const effort = 5;
    const evidence: string[] = [];
    if (effectiveInp !== undefined) evidence.push(`Field p75 INP: ${effectiveInp} ms (Pass ≤ 200 ms)`);
    if (lab.tbtMs !== undefined) evidence.push(`Lab Total Blocking Time (TBT): ${lab.tbtMs} ms`);
    if (lab.mainThreadWorkMs !== undefined) evidence.push(`Main-thread work: ${lab.mainThreadWorkMs} ms`);
    if (lab.longTasks.length > 0) {
      evidence.push(`${lab.longTasks.length} long task(s) detected (longest: ${Math.max(...lab.longTasks.map((t) => t.durationMs))} ms)`);
    }
    if (nextjs.scripts.thirdParties.length > 0) {
      evidence.push(
        `${nextjs.scripts.thirdParties.length} third-party scripts detected: ${nextjs.scripts.thirdParties.map((s) => s.name).join(", ")}`,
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
  if (nextjs.scripts.renderBlockingHead > 0 || nextjs.fonts.externalGoogleFontsLinks > 0 || nextjs.stylesheets.renderBlockingHead > 3) {
    const impact = nextjs.scripts.renderBlockingHead > 0 ? 8 : 6;
    const confidence = 9;
    const effort = 2;
    const evidence: string[] = [];
    if (nextjs.scripts.renderBlockingHead > 0) {
      evidence.push(`${nextjs.scripts.renderBlockingHead} synchronous render-blocking <script> tag(s) in <head>.`);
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
  if ((effectiveCls !== undefined && effectiveCls > 0.1) || nextjs.images.missingDimensionsCount >= 3) {
    const impact = (effectiveCls ?? 0) > 0.25 ? 9 : 7;
    const confidence = effectiveCls !== undefined && effectiveCls > 0.1 ? 9 : 7;
    const effort = 3;
    const evidence: string[] = [];
    if (effectiveCls !== undefined) evidence.push(`CLS: ${effectiveCls} (Good threshold ≤ 0.10)`);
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

  // Sort descending by ICE priorityScore
  findings.sort((a, b) => b.priorityScore - a.priorityScore);
  return findings;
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
