"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { buildRoiProposal } from "@/lib/audit/roi";
import type { AuditResult, ProspectRecord, RoiInputs } from "@/lib/audit/types";

interface RoiProposalBuilderProps {
  audit: AuditResult | null;
  prospect?: ProspectRecord | null;
}

function fmtUsd(n: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

export function RoiProposalBuilder({ audit, prospect }: RoiProposalBuilderProps) {
  const [inputs, setInputs] = useState<RoiInputs>({
    companyName: "Acme Commerce",
    url: "https://example.com",
    monthlyRevenueUsd: 500000,
    monthlySessions: 400000,
    conversionRatePct: 2.0,
    currentLcpMs: 4100,
    currentInpMs: 340,
    conservativeLiftPct: 3.0,
    tier: "tier2",
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (prospect) {
      setInputs((prev) => ({
        ...prev,
        companyName: prospect.companyName,
        url: prospect.url,
        monthlyRevenueUsd: prospect.estMonthlyRevenueUsd || prev.monthlyRevenueUsd,
        currentLcpMs: prospect.p75LcpMs ?? prev.currentLcpMs,
        currentInpMs: prospect.p75InpMs ?? prev.currentInpMs,
      }));
    } else if (audit) {
      const host = new URL(audit.normalizedUrl).hostname.replace(/^www\./, "");
      const company = host
        .split(".")[0]
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
      setInputs((prev) => ({
        ...prev,
        companyName: company,
        url: audit.normalizedUrl,
        currentLcpMs: audit.field.lcp?.p75 ?? audit.lab.lcpMs ?? prev.currentLcpMs,
        currentInpMs: audit.field.inp?.p75 ?? audit.lab.tbtMs ?? prev.currentInpMs,
      }));
    }
  }, [audit, prospect]);

  const output = useMemo(() => buildRoiProposal(inputs), [inputs]);

  const handleCopy = () => {
    navigator.clipboard.writeText(output.proposalMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const slug = inputs.companyName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const blob = new Blob([output.proposalMarkdown], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-cwv-rescue-proposal.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ratioTone = output.inSweetSpot
    ? "text-[var(--ok)]"
    : output.feeAsPctOfYearOneValue < 3
      ? "text-[var(--warn)]"
      : "text-[var(--bad)]";

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Economics Inputs */}
      <section className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] lg:col-span-5">
        <div className="border-b border-[var(--border)] px-5 py-3.5">
          <h3 className="text-sm font-semibold tracking-[-0.01em] text-[var(--fg)]">
            Client Economics
          </h3>
          <p className="mt-0.5 text-xs text-[var(--fg-secondary)]">
            Baseline metrics and engagement pricing tier.
          </p>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
                Company
              </label>
              <input
                value={inputs.companyName}
                onChange={(e) => setInputs({ ...inputs, companyName: e.target.value })}
                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
                Pricing Tier
              </label>
              <select
                value={inputs.tier}
                onChange={(e) =>
                  setInputs({ ...inputs, tier: e.target.value as RoiInputs["tier"] })
                }
                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="tier0">Tier 0 — Proof ($500–$750)</option>
                <option value="tier1">Tier 1 — Established ($3,000)</option>
                <option value="tier2">Tier 2 — Proven ($6,000)</option>
                <option value="tier3">Tier 3 — Specialist ($12,000)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
              Target URL
            </label>
            <input
              value={inputs.url}
              onChange={(e) => setInputs({ ...inputs, url: e.target.value })}
              className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
                Monthly Rev ($)
              </label>
              <input
                type="number"
                step={25000}
                value={inputs.monthlyRevenueUsd}
                onChange={(e) =>
                  setInputs({ ...inputs, monthlyRevenueUsd: Math.max(0, Number(e.target.value)) })
                }
                className="tabular h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
                Sessions / mo
              </label>
              <input
                type="number"
                step={10000}
                value={inputs.monthlySessions}
                onChange={(e) =>
                  setInputs({ ...inputs, monthlySessions: Math.max(0, Number(e.target.value)) })
                }
                className="tabular h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
                Conv. Rate (%)
              </label>
              <input
                type="number"
                step={0.1}
                value={inputs.conversionRatePct}
                onChange={(e) =>
                  setInputs({ ...inputs, conversionRatePct: Math.max(0.1, Number(e.target.value)) })
                }
                className="tabular h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
                Current p75 LCP (ms)
              </label>
              <input
                type="number"
                step={100}
                value={inputs.currentLcpMs}
                onChange={(e) => setInputs({ ...inputs, currentLcpMs: Number(e.target.value) })}
                className="tabular h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
                Current p75 INP (ms)
              </label>
              <input
                type="number"
                step={20}
                value={inputs.currentInpMs}
                onChange={(e) => setInputs({ ...inputs, currentInpMs: Number(e.target.value) })}
                className="tabular h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>

          <div className="border-t border-[var(--border)] pt-4">
            <div className="mb-2 flex items-baseline justify-between text-xs">
              <span className="font-medium text-[var(--fg-secondary)]">
                Conservative Conversion Lift
              </span>
              <span className="tabular font-mono font-semibold text-[var(--fg)]">
                +{inputs.conservativeLiftPct}%
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              step={0.5}
              value={inputs.conservativeLiftPct}
              onChange={(e) =>
                setInputs({ ...inputs, conservativeLiftPct: Number(e.target.value) })
              }
              className="np-range w-full"
            />
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--fg-muted)]">
              Framed conservatively against public benchmarks (Vodafone, Deloitte) as modelled
              scenarios rather than guarantees.
            </p>
          </div>
        </div>
      </section>

      {/* Right: Modelled Impact + 3-Option Proposal */}
      <section className="flex flex-col justify-between overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] lg:col-span-7">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-[var(--fg)]">
              Modelled Business Impact
            </h3>
            <span className={`tabular font-mono text-xs font-medium ${ratioTone}`}>
              Fee = {output.feeAsPctOfYearOneValue}% of Yr-1 value{" "}
              {output.inSweetSpot
                ? "(3–10% target)"
                : output.feeAsPctOfYearOneValue < 3
                  ? "(under-indexed)"
                  : "(>10% — trim scope)"}
            </span>
          </div>

          {/* 3-Metric Band */}
          <div className="grid divide-y divide-[var(--border)] border-b border-[var(--border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <div className="text-[11px] text-[var(--fg-muted)]">Projected Conversion</div>
              <div className="tabular mt-1 font-mono text-lg font-semibold text-[var(--fg)]">
                {inputs.conversionRatePct}% →{" "}
                <span className="text-[var(--ok)]">{output.projectedConversionRatePct}%</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-[var(--fg-muted)]">Incremental Monthly</div>
              <div className="tabular mt-1 font-mono text-lg font-semibold text-[var(--ok)]">
                +{fmtUsd(output.incrementalMonthlyRevenueUsd)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-[var(--fg-muted)]">Modelled Annual Value</div>
              <div className="tabular mt-1 font-mono text-lg font-semibold text-[var(--fg)]">
                +{fmtUsd(output.incrementalAnnualRevenueUsd)}
              </div>
            </div>
          </div>

          {/* 3-Option Proposal Grid */}
          <div className="grid gap-3 p-5 md:grid-cols-3">
            {output.options.map((opt) => (
              <div
                key={opt.code}
                className={`flex flex-col justify-between rounded-md border p-4 ${
                  opt.recommended
                    ? "border-[var(--fg)] bg-[var(--surface-subtle)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
                      Option {opt.code}
                    </span>
                    {opt.recommended && (
                      <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-fg)]">
                        Recommended
                      </span>
                    )}
                  </div>
                  <h4 className="mt-1.5 text-sm font-semibold text-[var(--fg)]">{opt.name}</h4>
                  <div className="tabular mt-2 font-mono text-xl font-semibold text-[var(--fg)]">
                    {opt.priceLabel}
                  </div>
                  <div className="text-[11px] text-[var(--fg-muted)]">{opt.timeline}</div>

                  <ul className="mt-3.5 space-y-2 border-t border-[var(--border)] pt-3 text-[11px] leading-snug text-[var(--fg-secondary)]">
                    {opt.scope.map((s, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-[var(--fg)]" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3">
          <span className="text-[11px] text-[var(--fg-muted)]">
            Terms: 50% upfront · Net-15 balance
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[var(--fg-secondary)]" />
              )}
              {copied ? "Copied" : "Copy Markdown"}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Download className="h-3.5 w-3.5" />
              Download .md
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
