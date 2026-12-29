import type { AuditResult } from "./types";

export interface TeardownAssets {
  loomScript: string;
  coldEmailSubject: string;
  coldEmailBody: string;
  agencyEmailSubject: string;
  agencyEmailBody: string;
  fullReportMarkdown: string;
}

function fmtMs(ms?: number | null): string {
  if (ms === undefined || ms === null) return "N/A";
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

export function generateTeardownAssets(
  audit: AuditResult,
  opts?: {
    consultantName?: string;
    recipientName?: string;
    agencyName?: string;
    loomLinkPlaceholder?: string;
  },
): TeardownAssets {
  const consultant = opts?.consultantName || "[Your Name]";
  const recipient = opts?.recipientName || "[First Name]";
  const agency = opts?.agencyName || "[Agency Name]";
  const loomLink = opts?.loomLinkPlaceholder || "[LOOM_LINK]";

  const host = new URL(audit.normalizedUrl).hostname.replace(/^www\./, "");
  const top1 = audit.top3Findings[0];
  const top2 = audit.top3Findings[1];
  const top3 = audit.top3Findings[2];

  const lcpText = audit.field.lcp
    ? `${fmtMs(audit.field.lcp.p75)} p75 mobile LCP (CrUX 28-day)`
    : audit.lab.lcpMs
      ? `${fmtMs(audit.lab.lcpMs)} lab LCP`
      : `${fmtMs(audit.nextjs.measuredTtfbMs)} live server TTFB`;

  const inpText = audit.field.inp
    ? `${fmtMs(audit.field.inp.p75)} p75 INP`
    : audit.lab.tbtMs
      ? `${fmtMs(audit.lab.tbtMs)} lab TBT`
      : `${audit.nextjs.scripts.thirdPartyCount} third-party scripts`;

  const clsText = audit.field.cls
    ? `${audit.field.cls.p75} p75 CLS`
    : audit.lab.cls !== undefined
      ? `${audit.lab.cls} lab CLS`
      : `${audit.nextjs.images.missingDimensionsCount} unsized images`;

  const routerLabel =
    audit.nextjs.routerType === "app-router"
      ? "Next.js App Router"
      : audit.nextjs.routerType === "pages-router"
        ? "Next.js Pages Router"
        : audit.nextjs.isNextJs
          ? "Next.js"
          : "web stack";

  const dominantSubpartLabel: Record<string, string> = {
    ttfb: "Time to First Byte (server/cache latency)",
    "resource-load-delay": "Resource Load Delay (LCP image discovered late)",
    "resource-load-duration": "Resource Load Duration (heavy/unoptimized hero asset)",
    "element-render-delay": "Element Render Delay (blocking head assets / hydration)",
  };

  // 1. 5-Minute Loom Teardown Script (Playbook Week 2 exact structure)
  const loomScript = `# 5-Minute Loom Teardown Script — ${host}

**Goal:** Show real evidence they missed, explain the exact Next.js root cause, outline the fix, and end with **no hard pitch**.

---

### [0:00 – 0:45] Real-User Field Baseline (CrUX / PageSpeed)
- Open the site on screen (${audit.normalizedUrl}) + show your CrUX/PSI panel.
- *"Hey ${recipient}, quick 5-minute performance teardown on ${host} — no pitch, just spotted a couple of specific ${routerLabel} bottlenecks your team can fix quickly."*
- Call out the exact numbers:
  - **LCP:** ${lcpText} (target ≤ 2.5s)
  - **INP:** ${inpText} (target ≤ 200ms)
  - **CLS:** ${clsText} (target ≤ 0.10)
  - **Architecture detected:** ${routerLabel} on ${audit.nextjs.hostingPlatform}

### [0:45 – 2:00] The Primary Bottleneck (LCP Subparts / Main Thread)
- Show the **LCP 4-subpart breakdown**:
  - TTFB: **${fmtMs(audit.lcpSubparts.ttfbMs)}**
  - Resource Load Delay: **${fmtMs(audit.lcpSubparts.resourceLoadDelayMs)}**
  - Resource Load Duration: **${fmtMs(audit.lcpSubparts.resourceLoadDurationMs)}**
  - Element Render Delay: **${fmtMs(audit.lcpSubparts.elementRenderDelayMs)}**
  - Dominant bottleneck: **${dominantSubpartLabel[audit.lcpSubparts.dominantPart]}**
${
  top1
    ? `- Walk through Finding #1 (**${top1.title}**):\n  - Evidence to point at in DevTools:\n${top1.evidence.map((e) => `    - ${e}`).join("\n")}`
    : "- Walk through the waterfall and highlight the longest critical chain."
}

### [2:00 – 3:30] Next.js-Specific Root Causes (#2 & #3)
${
  top2
    ? `- **Finding #2 — ${top2.title}:**\n  - Root cause: ${top2.rootCause}\n  - Evidence: ${top2.evidence[0] || "Observed in network/HTML inspection"}`
    : ""
}
${
  top3
    ? `- **Finding #3 — ${top3.title}:**\n  - Root cause: ${top3.rootCause}\n  - Evidence: ${top3.evidence[0] || "Observed in network/HTML inspection"}`
    : ""
}
- Point out Next.js payload & cache headers:
  - Cache headers: \`x-vercel-cache: ${audit.nextjs.cacheHeaders.xVercelCache ?? "none"}\` | \`x-nextjs-cache: ${audit.nextjs.cacheHeaders.xNextjsCache ?? "none"}\` | \`cache-control: ${audit.nextjs.cacheHeaders.cacheControl ?? "none"}\`
  - Serialized payload: ${audit.nextjs.payloads.nextDataKb > 0 ? `__NEXT_DATA__ = ${audit.nextjs.payloads.nextDataKb} KB` : `RSC __next_f stream = ${audit.nextjs.payloads.rscFlightKb} KB`}
  - Third-party scripts detected (${audit.nextjs.scripts.thirdPartyCount}): ${audit.nextjs.scripts.thirdParties.map((s) => s.name).join(", ") || "None detected in initial HTML"}

### [3:30 – 4:30] Roughly What I'd Ship First
${audit.top3Findings
  .map((f, i) => `${i + 1}. **${f.title}** (${f.estimatedHours}) — ${f.nextJsFix}`)
  .join("\n")}

### [4:30 – 5:00] Zero-Friction Close
- *"That's it — if your frontend team wants the exact notes or wants me to just open the PRs and re-measure on 28-day field data, just reply and I'll send them over. Either way, hope this saves your engineers a few hours of digging."*
`;

  // 2. Cold Email to VP Eng / Head of Engineering / Founder (Subject names the specific problem)
  const problemHook =
    audit.field.inp && audit.field.inp.rating !== "good"
      ? `${host}'s ${fmtMs(audit.field.inp.p75)} p75 INP on ${routerLabel}`
      : audit.field.lcp && audit.field.lcp.rating !== "good"
        ? `${host}'s ${fmtMs(audit.field.lcp.p75)} mobile LCP (${dominantSubpartLabel[audit.lcpSubparts.dominantPart].split("(")[0].trim()})`
        : top1
          ? `${top1.title.toLowerCase()} on ${host}`
          : `Next.js Core Web Vitals findings on ${host}`;

  const coldEmailSubject = problemHook;
  const coldEmailBody = `Hi ${recipient},

I was looking at ${host}'s ${routerLabel} setup and noticed ${
    audit.field.lcp && audit.field.lcp.rating !== "good"
      ? `your 28-day Chrome UX field LCP is sitting at ${fmtMs(audit.field.lcp.p75)} (and INP at ${inpText})`
      : top1
        ? `a concrete performance bottleneck: ${top1.title} (${top1.evidence[0] || ""})`
        : `a few quick Core Web Vitals opportunities`
  }.

I recorded a 5-minute teardown video walking through the exact bottleneck and what I'd change in the Next.js codebase to fix it:
${loomLink}

The short version:
${audit.top3Findings
  .map((f, i) => `${i + 1}. ${f.title} — ${f.expectedGain}`)
  .join("\n")}

No pitch attached — feel free to hand this straight to your engineers. If you'd rather have someone ship the fixes as PRs and verify the 28-day CrUX pass, happy to chat for 10 minutes.

Best,
${consultant}`;

  // 3. Agency Channel Email (Week 4 playbook exact positioning)
  const agencyEmailSubject = `CWV / Next.js performance help for clients like ${host}`;
  const agencyEmailBody = `Hi ${recipient},

I noticed ${agency} works with Next.js sites like ${host}. Looking at their public Chrome UX data, they're currently seeing ${lcpText} and ${inpText} — mostly driven by ${top1 ? top1.title.toLowerCase() : "hydration and rendering overhead"}.

I'm a Next.js performance specialist — I don't hand over PDF audits, I ship the actual PRs (App Router caching, INP main-thread fixes, LCP subparts) and verify the 28-day field pass.

If Core Web Vitals ever comes up with your Next.js clients and you don't want to pull your core dev team off roadmap work, I'd love to be your go-to frontend performance specialist (white-label or direct).

Recorded a quick 3-minute breakdown of what I saw on ${host} here: ${loomLink}

Worth a quick intro?

Best,
${consultant}`;

  // 4. Full Markdown Audit Report (Week 5 delivery template)
  const fullReportMarkdown = `# Next.js Performance Diagnostic Report — ${host}

**Target URL:** ${audit.normalizedUrl}  
**Strategy:** ${audit.strategy.toUpperCase()}  
**Audited At:** ${new Date(audit.auditedAt).toLocaleString()}  
**Stack Detected:** ${routerLabel} (${audit.nextjs.confidence}) on ${audit.nextjs.hostingPlatform}  
**Health Score:** ${audit.healthScore}/100 | **Lead Grade:** ${audit.opportunityGrade}

---

## 1. Executive Summary

| Metric | Field (28-day p75 CrUX) | Lab (Lighthouse) | Target (Good) |
|---|---|---|---|
| **LCP** | ${audit.field.lcp ? `${fmtMs(audit.field.lcp.p75)} (${audit.field.lcp.rating})` : "No field data"} | ${fmtMs(audit.lab.lcpMs)} | ≤ 2.50s |
| **INP / TBT** | ${audit.field.inp ? `${fmtMs(audit.field.inp.p75)} (${audit.field.inp.rating})` : "No field data"} | ${audit.lab.tbtMs !== undefined ? `${audit.lab.tbtMs}ms TBT` : "N/A"} | ≤ 200ms INP |
| **CLS** | ${audit.field.cls ? `${audit.field.cls.p75} (${audit.field.cls.rating})` : "No field data"} | ${audit.lab.cls !== undefined ? audit.lab.cls : "N/A"} | ≤ 0.10 |
| **TTFB** | ${audit.field.ttfb ? `${fmtMs(audit.field.ttfb.p75)} (${audit.field.ttfb.rating})` : "No field data"} | ${fmtMs(audit.lab.ttfbMs ?? audit.nextjs.measuredTtfbMs)} | ≤ 800ms |

### LCP 4-Subpart Breakdown (${audit.lcpSubparts.source})
- **TTFB:** ${fmtMs(audit.lcpSubparts.ttfbMs)}
- **Resource Load Delay:** ${fmtMs(audit.lcpSubparts.resourceLoadDelayMs)}
- **Resource Load Duration:** ${fmtMs(audit.lcpSubparts.resourceLoadDurationMs)}
- **Element Render Delay:** ${fmtMs(audit.lcpSubparts.elementRenderDelayMs)}
- **Dominant Bottleneck:** ${dominantSubpartLabel[audit.lcpSubparts.dominantPart]}

---

## 2. Prioritization Matrix (Impact × Confidence ÷ Effort)

| Rank | Finding | Category | Severity | Impact | Confidence | Effort | Priority Score | Est. Effort |
|---:|---|---|---|---:|---:|---:|---:|---|
${audit.findings
  .map(
    (f, idx) =>
      `| ${idx + 1} | ${f.title} | ${f.category} | ${f.severity.toUpperCase()} | ${f.impact} | ${f.confidence} | ${f.effort} | **${f.priorityScore}** | ${f.estimatedHours} |`,
  )
  .join("\n")}

---

## 3. Top 3 Engineering Findings & Fixes

${audit.top3Findings
  .map(
    (f, idx) => `### #${idx + 1}. ${f.title}
- **Category:** ${f.category} | **Severity:** ${f.severity.toUpperCase()} | **ICE Score:** ${f.priorityScore}
- **Symptom:** ${f.symptom}
- **Evidence:**
${f.evidence.map((e) => `  - ${e}`).join("\n")}
- **Root Cause:** ${f.rootCause}
- **Recommended Next.js Fix:** ${f.nextJsFix}
- **Expected Impact:** ${f.expectedGain} (Effort: ${f.estimatedHours})
${f.codeHint ? `\n\`\`\`tsx\n${f.codeHint}\n\`\`\`\n` : ""}`,
  )
  .join("\n")}

---

## 4. Next.js Telemetry Snapshot

- **HTTP Status / Redirects:** ${audit.nextjs.statusCode} (${audit.nextjs.redirectCount} redirects) | Live TTFB: ${audit.nextjs.measuredTtfbMs}ms
- **HTML Size:** ${audit.nextjs.htmlSizeKb} KB | Content-Encoding: ${audit.nextjs.contentEncoding ?? "none"}
- **Cache Headers:** \`cache-control: ${audit.nextjs.cacheHeaders.cacheControl ?? "none"}\` | \`x-vercel-cache: ${audit.nextjs.cacheHeaders.xVercelCache ?? "none"}\` | \`x-nextjs-cache: ${audit.nextjs.cacheHeaders.xNextjsCache ?? "none"}\`
- **Serialized Data:** \`__NEXT_DATA__\`: ${audit.nextjs.payloads.nextDataKb} KB | RSC \`__next_f\`: ${audit.nextjs.payloads.rscFlightKb} KB (${audit.nextjs.payloads.rscChunkCount} chunks)
- **Scripts:** ${audit.nextjs.scripts.total} total (${audit.nextjs.scripts.renderBlockingHead} blocking in \`<head>\`), ${audit.nextjs.scripts.thirdPartyCount} third-party scripts detected
- **Images:** ${audit.nextjs.images.totalImages} total (${audit.nextjs.images.usesNextImageCount} via \`next/image\`, ${audit.nextjs.images.missingDimensionsCount} missing dimensions, ${audit.nextjs.images.lazyLoadedHeroCandidates} lazy hero candidates)
- **Fonts:** \`next/font\` detected: ${audit.nextjs.fonts.usesNextFont ? "Yes" : "No"} | External Google Fonts links: ${audit.nextjs.fonts.externalGoogleFontsLinks}

---
*Note: Field data reflects a 28-day rolling window in Chrome UX Report (CrUX). Lab improvements verify immediately upon PR merge; field CrUX improvements reflect over the subsequent 28 days.*
`;

  return {
    loomScript,
    coldEmailSubject,
    coldEmailBody,
    agencyEmailSubject,
    agencyEmailBody,
    fullReportMarkdown,
  };
}
