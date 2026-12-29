"use client";

import React, { useMemo, useState } from "react";
import { Building2, Check, Copy, Download, FileText, Mail, Video } from "lucide-react";
import { generateTeardownAssets } from "@/lib/audit/teardown";
import type { AuditResult } from "@/lib/audit/types";

interface TeardownStudioProps {
  audit: AuditResult | null;
  consultantName: string;
}

export function TeardownStudio({ audit, consultantName }: TeardownStudioProps) {
  const [recipientName, setRecipientName] = useState("Alex");
  const [agencyName, setAgencyName] = useState("Growth Agency");
  const [loomLink, setLoomLink] = useState("https://loom.com/share/your-teardown");
  const [activeDoc, setActiveDoc] = useState<"loom" | "cold" | "agency" | "report">("loom");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const assets = useMemo(() => {
    if (!audit) return null;
    return generateTeardownAssets(audit, {
      consultantName: consultantName || "[Your Name]",
      recipientName,
      agencyName,
      loomLinkPlaceholder: loomLink,
    });
  }, [audit, consultantName, recipientName, agencyName, loomLink]);

  if (!audit || !assets) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-10 text-center">
        <Video className="mx-auto h-8 w-8 text-zinc-600" />
        <h3 className="mt-3 text-sm font-semibold text-white">No Audit Loaded Yet</h3>
        <p className="mt-1 text-xs text-zinc-400">
          Run an audit on the <strong>Site Audit</strong> tab (or pick a site from{" "}
          <strong>Prospect Tracker</strong>) to auto-generate a 5-minute Loom teardown script,
          cold outreach email, agency pitch, and full diagnostic report.
        </p>
      </div>
    );
  }

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const downloadMarkdown = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const host = new URL(audit.normalizedUrl).hostname.replace(/^www\./, "");

  return (
    <div className="space-y-5">
      {/* Personalization Controls */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Teardown & Outreach Studio — <span className="text-emerald-400">{host}</span>
            </h3>
            <p className="text-xs text-zinc-400">
              Built directly from your Week 2–8 playbook: evidence-first 5-min Loom, problem-named
              subject line, zero-pitch close.
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Recipient First Name
            </label>
            <input
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Loom Video Link
            </label>
            <input
              value={loomLink}
              onChange={(e) => setLoomLink(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Agency Name (for Agency Pitch)
            </label>
            <input
              value={agencyName}
              onChange={(e) => setAgencyName(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Document Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["loom", "5-Min Loom Script", Video],
            ["cold", "Cold Email (VP Eng / Founder)", Mail],
            ["agency", "Agency Channel Pitch", Building2],
            ["report", "Full Diagnostic Report (.md)", FileText],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setActiveDoc(key)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
              activeDoc === key
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                : "border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Active Document Panel */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
        {activeDoc === "loom" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-white">5-Minute Loom Teardown Teleprompter</h4>
              <div className="flex gap-2">
                <button
                  onClick={() => copyText("loom", assets.loomScript)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
                >
                  {copiedKey === "loom" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === "loom" ? "Copied" : "Copy Script"}
                </button>
                <button
                  onClick={() => downloadMarkdown(`${host}-loom-script.md`, assets.loomScript)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  .md
                </button>
              </div>
            </div>
            <pre className="max-h-[540px] overflow-y-auto whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-sans text-xs leading-relaxed text-zinc-200">
              {assets.loomScript}
            </pre>
          </div>
        )}

        {activeDoc === "cold" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-white">Direct Cold Email (VP Eng / Founder)</h4>
              <button
                onClick={() =>
                  copyText("cold", `Subject: ${assets.coldEmailSubject}\n\n${assets.coldEmailBody}`)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
              >
                {copiedKey === "cold" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === "cold" ? "Copied Email" : "Copy Subject + Body"}
              </button>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs">
              <span className="mr-2 font-semibold text-zinc-400">Subject:</span>
              <span className="text-emerald-300">{assets.coldEmailSubject}</span>
            </div>
            <pre className="whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-sans text-xs leading-relaxed text-zinc-200">
              {assets.coldEmailBody}
            </pre>
          </div>
        )}

        {activeDoc === "agency" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-white">SEO / Growth Agency Partner Pitch</h4>
              <button
                onClick={() =>
                  copyText(
                    "agency",
                    `Subject: ${assets.agencyEmailSubject}\n\n${assets.agencyEmailBody}`,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
              >
                {copiedKey === "agency" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === "agency" ? "Copied Pitch" : "Copy Subject + Body"}
              </button>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs">
              <span className="mr-2 font-semibold text-zinc-400">Subject:</span>
              <span className="text-sky-300">{assets.agencyEmailSubject}</span>
            </div>
            <pre className="whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-sans text-xs leading-relaxed text-zinc-200">
              {assets.agencyEmailBody}
            </pre>
          </div>
        )}

        {activeDoc === "report" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-white">Client Diagnostic Report (Markdown)</h4>
              <div className="flex gap-2">
                <button
                  onClick={() => copyText("report", assets.fullReportMarkdown)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
                >
                  {copiedKey === "report" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === "report" ? "Copied" : "Copy Markdown"}
                </button>
                <button
                  onClick={() => downloadMarkdown(`${host}-perf-report.md`, assets.fullReportMarkdown)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .md
                </button>
              </div>
            </div>
            <pre className="max-h-[540px] overflow-y-auto whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-300">
              {assets.fullReportMarkdown}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
