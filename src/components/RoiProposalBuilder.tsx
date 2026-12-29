"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Copy, DollarSign, Download, Sparkles } from "lucide-react";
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

  return (
    <div className="space-y-6">
      {/* Inputs + Live Value Math */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Client Economics & Pricing Tier</h3>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Company Name</label>
              <input
                value={inputs.companyName}
                onChange={(e) => setInputs({ ...inputs, companyName: e.target.value })}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Pricing Tier (Ladder)</label>
              <select
                value={inputs.tier}
                onChange={(e) =>
                  setInputs({ ...inputs, tier: e.target.value as RoiInputs["tier"] })
                }
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="tier0">Tier 0 — Proof ($500–$750)</option>
                <option value="tier1">Tier 1 — Established ($3,000)</option>
                <option value="tier2">Tier 2 — Proven ($6,000)</option>
                <option value="tier3">Tier 3 — Specialist ($12,000)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">Target URL</label>
            <input
              value={inputs.url}
              onChange={(e) => setInputs({ ...inputs, url: e.target.value })}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Monthly Revenue ($)</label>
              <input
                type="number"
                step={25000}
                value={inputs.monthlyRevenueUsd}
                onChange={(e) =>
                  setInputs({ ...inputs, monthlyRevenueUsd: Math.max(0, Number(e.target.value)) })
                }
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Monthly Sessions</label>
              <input
                type="number"
                step={10000}
                value={inputs.monthlySessions}
                onChange={(e) =>
                  setInputs({ ...inputs, monthlySessions: Math.max(0, Number(e.target.value)) })
                }
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Conversion (%)</label>
              <input
                type="number"
                step={0.1}
                value={inputs.conversionRatePct}
                onChange={(e) =>
                  setInputs({ ...inputs, conversionRatePct: Math.max(0.1, Number(e.target.value)) })
                }
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-white"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Current p75 LCP (ms)</label>
              <input
                type="number"
                step={100}
                value={inputs.currentLcpMs}
                onChange={(e) => setInputs({ ...inputs, currentLcpMs: Number(e.target.value) })}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Current p75 INP (ms)</label>
              <input
                type="number"
                step={20}
                value={inputs.currentInpMs}
                onChange={(e) => setInputs({ ...inputs, currentInpMs: Number(e.target.value) })}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-white"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-[11px]">
              <span className="text-zinc-400">Conservative Relative Conversion Lift</span>
              <span className="font-mono font-bold text-emerald-400">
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
              className="w-full accent-emerald-500"
            />
            <p className="mt-1 text-[10px] text-zinc-500">
              Benchmarks (Vodafone ~8%, Deloitte) framed conservatively at ~half typical lift;
              always presented as modelled benchmarks, never guarantees.
            </p>
          </div>
        </div>

        {/* Live ROI Output */}
        <div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-7">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-white">
                  Modelled Business Impact (For VP Eng / CFO Forward)
                </h3>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  output.inSweetSpot
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : output.feeAsPctOfYearOneValue < 3
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                      : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                }`}
              >
                Fee = {output.feeAsPctOfYearOneValue}% of Yr-1 Value{" "}
                {output.inSweetSpot
                  ? "(3–10% Sweet Spot)"
                  : output.feeAsPctOfYearOneValue < 3
                    ? "(Room to Price Higher)"
                    : "(>10% — Trim Scope or Tier)"}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3.5">
                <div className="text-[11px] text-zinc-400">Conversion Rate</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">
                  {inputs.conversionRatePct}% →{" "}
                  <span className="text-emerald-400">{output.projectedConversionRatePct}%</span>
                </div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3.5">
                <div className="text-[11px] text-zinc-400">Incremental Monthly Rev</div>
                <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
                  +{fmtUsd(output.incrementalMonthlyRevenueUsd)}/mo
                </div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3.5">
                <div className="text-[11px] text-zinc-400">Modelled Annual Value</div>
                <div className="mt-1 font-mono text-lg font-bold text-amber-300">
                  +{fmtUsd(output.incrementalAnnualRevenueUsd)}/yr
                </div>
              </div>
            </div>

            {/* 3-Option Proposal Cards */}
            <div className="grid gap-3 md:grid-cols-3">
              {output.options.map((opt) => (
                <div
                  key={opt.code}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    opt.recommended
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-zinc-800 bg-zinc-950/60"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-zinc-400">
                        OPTION {opt.code}
                      </span>
                      {opt.recommended && (
                        <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950">
                          TARGET
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-white">{opt.name}</h4>
                    <div className="mt-2 font-mono text-xl font-bold text-emerald-300">
                      {opt.priceLabel}
                    </div>
                    <div className="text-[11px] text-zinc-400">{opt.timeline}</div>
                    <ul className="mt-3 space-y-1.5 text-[11px] text-zinc-300">
                      {opt.scope.map((s, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-4">
            <span className="text-[11px] text-zinc-400">
              Rules: 50% deposit upfront · Net-15 balance · Always quote 3 options (A makes B
              complete, C makes B look affordable).
            </span>
            <div className="flex gap-2">
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied Proposal!" : "Copy Markdown"}
              </button>
              <button
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                <Download className="h-3.5 w-3.5" />
                Download .md
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
