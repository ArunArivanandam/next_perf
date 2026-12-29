import type { ProposalOption, RoiInputs, RoiProposalOutput } from "./types";

const TIER_PRICING: Record<
  RoiInputs["tier"],
  {
    label: string;
    diagFee: number;
    rescueFee: number;
    retainerMonthly: number;
  }
> = {
  tier0: {
    label: "Tier 0 — Proof Engagement (Introductory Cap: 3 Clients)",
    diagFee: 500,
    rescueFee: 750,
    retainerMonthly: 1000,
  },
  tier1: {
    label: "Tier 1 — Established CWV Rescue",
    diagFee: 1500,
    rescueFee: 3000,
    retainerMonthly: 1500,
  },
  tier2: {
    label: "Tier 2 — Proven Performance Rescue",
    diagFee: 2500,
    rescueFee: 6000,
    retainerMonthly: 2500,
  },
  tier3: {
    label: "Tier 3 — Enterprise / Next.js 16 Specialist",
    diagFee: 4500,
    rescueFee: 12000,
    retainerMonthly: 3500,
  },
};

function fmtUsd(n: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

export function buildRoiProposal(inputs: RoiInputs): RoiProposalOutput {
  const pricing = TIER_PRICING[inputs.tier];
  const relativeLiftFactor = inputs.conservativeLiftPct / 100;
  const projectedConversionRatePct =
    Math.round(inputs.conversionRatePct * (1 + relativeLiftFactor) * 1000) / 1000;
  const incrementalMonthlyRevenueUsd = Math.round(inputs.monthlyRevenueUsd * relativeLiftFactor);
  const incrementalAnnualRevenueUsd = incrementalMonthlyRevenueUsd * 12;

  const recommendedFeeUsd = pricing.rescueFee;
  const feeAsPctOfYearOneValue =
    incrementalAnnualRevenueUsd > 0
      ? Math.round((recommendedFeeUsd / incrementalAnnualRevenueUsd) * 1000) / 10
      : 0;

  const inSweetSpot = feeAsPctOfYearOneValue >= 3 && feeAsPctOfYearOneValue <= 10;

  const options: ProposalOption[] = [
    {
      code: "A",
      name: "Diagnostic",
      recommended: false,
      scope: [
        "Full CrUX field + DevTools flamegraph & waterfall analysis",
        "Next.js App/Pages Router, caching & hydration payload audit",
        "Prioritized engineering roadmap (Impact × Confidence ÷ Effort)",
        "60-minute walkthrough with your engineering team (your team ships fixes)",
      ],
      priceLabel: fmtUsd(pricing.diagFee),
      numericFeeUsd: pricing.diagFee,
      timeline: "1 week",
    },
    {
      code: "B",
      name: "Core Web Vitals Rescue",
      recommended: true,
      scope: [
        "Everything in Option A (Diagnostic)",
        "Production-ready Pull Requests implementing the top 3 highest-ROI fixes",
        "Before/after lab verification + code review with your engineers",
        "28-day CrUX field re-measurement report verifying real-user impact",
      ],
      priceLabel: fmtUsd(pricing.rescueFee),
      numericFeeUsd: pricing.rescueFee,
      timeline: "3 weeks + 28-day field verification",
    },
    {
      code: "C",
      name: "Rescue + Regression Watch",
      recommended: false,
      scope: [
        "Everything in Option B (Core Web Vitals Rescue)",
        "CI performance budgets (Lighthouse CI) blocking regressions in PRs",
        "Real-user monitoring (RUM) alerts + monthly Core Web Vitals review",
        "Ongoing monthly engineering hours to keep LCP/INP/CLS green as features ship",
      ],
      priceLabel: `${fmtUsd(pricing.rescueFee)} + ${fmtUsd(pricing.retainerMonthly)}/mo`,
      numericFeeUsd: pricing.rescueFee,
      retainerMonthlyUsd: pricing.retainerMonthly,
      timeline: "3-week Rescue + 3-month minimum Watch",
    },
  ];

  const proposalMarkdown = `# Core Web Vitals Rescue Proposal — ${inputs.companyName}

**Target Property:** ${inputs.url}  
**Positioning:** Pass Core Web Vitals in real-user field data — fixes shipped as production PRs, not a PDF.

---

## 1. Current Baseline & Business Context

- **Monthly Revenue:** ${fmtUsd(inputs.monthlyRevenueUsd)} (${inputs.monthlySessions.toLocaleString()} sessions/mo @ ${inputs.conversionRatePct}% conversion)
- **Current p75 Mobile LCP:** ${(inputs.currentLcpMs / 1000).toFixed(2)}s *(target ≤ 2.50s)*
- **Current p75 INP:** ${inputs.currentInpMs}ms *(target ≤ 200ms)*

## 2. Conservative Value Modelling

Industry benchmarks show measurable revenue sensitivity to Core Web Vitals — Vodafone reported ~8% conversion lift from a 31% LCP improvement, and Deloitte's *Milliseconds Make Millions* found consistent retail lift per 0.1s improvement. **These are industry benchmarks, not guaranteed outcomes.**

Modelling conservatively at **${inputs.conservativeLiftPct}% relative conversion lift** (roughly half of typical benchmark reports):
- Conversion rate: **${inputs.conversionRatePct}% → ${projectedConversionRatePct}%**
- Modelled incremental revenue: **+${fmtUsd(incrementalMonthlyRevenueUsd)}/month (~${fmtUsd(incrementalAnnualRevenueUsd)}/year)**
- Option B investment (**${fmtUsd(recommendedFeeUsd)}**) = **${feeAsPctOfYearOneValue}%** of modelled year-one value

---

## 3. Engagement Options

| Option | Scope | Timeline | Investment |
|---|---|---|---|
| **A. Diagnostic** | Findings, evidence, prioritized Next.js roadmap. Your team implements. | 1 week | **${fmtUsd(pricing.diagFee)}** |
| **B. Core Web Vitals Rescue** *(Recommended)* | Diagnostic + top 3 fixes shipped as PRs + 28-day CrUX field re-measurement | 3 weeks | **${fmtUsd(pricing.rescueFee)}** |
| **C. Rescue + Watch** | Option B + CI performance budgets, RUM alerts & monthly regression prevention | 3 weeks + ongoing | **${fmtUsd(pricing.rescueFee)} + ${fmtUsd(pricing.retainerMonthly)}/mo** |

---

## 4. Terms & Measurement Guarantee

- **Payment Terms:** 50% deposit upon kickoff; 50% Net-15 upon PR delivery.
- **Measurement:** Lab improvements verify immediately on merge; Chrome UX Report (CrUX) field data updates over a 28-day rolling window, so Option B & C include a scheduled 28-day field re-measurement review.
${inputs.tier === "tier0" ? "- **Introductory Proof Terms:** Discounted rate for my first 3 Next.js performance engagements in exchange for commitment to merge approved fixes and permission to publish anonymized/named before-and-after results.\n" : ""}`;

  return {
    projectedConversionRatePct,
    incrementalMonthlyRevenueUsd,
    incrementalAnnualRevenueUsd,
    recommendedFeeUsd,
    feeAsPctOfYearOneValue,
    inSweetSpot,
    options,
    proposalMarkdown,
  };
}
