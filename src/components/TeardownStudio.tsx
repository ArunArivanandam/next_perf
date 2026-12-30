"use client";

import React, { useMemo, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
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
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
        <h3 className="text-sm font-semibold text-[var(--fg)]">No Audit Loaded</h3>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--fg-secondary)]">
          Run an audit on the <strong className="text-[var(--fg)]">Audit</strong> tab or open a
          saved site from <strong className="text-[var(--fg)]">Prospects</strong> to generate a
          Loom teardown script, outreach copy, and diagnostic Markdown report.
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

  const docTabs = [
    { key: "loom" as const, label: "Loom Script" },
    { key: "cold" as const, label: "Cold Email" },
    { key: "agency" as const, label: "Agency Pitch" },
    { key: "report" as const, label: "Diagnostic Report" },
  ];

  return (
    <div className="space-y-6">
      {/* Context & Personalization Bar */}
      <section className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-[var(--fg)]">
              Teardown &amp; Outreach
              <span className="ml-2 font-mono text-xs font-normal text-[var(--fg-secondary)]">
                {host}
              </span>
            </h3>
          </div>
          <span className="text-[11px] text-[var(--fg-muted)]">
            Evidence-first script and outreach drafts populated from audit telemetry
          </span>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
              Recipient Name
            </label>
            <input
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
              Loom Video URL
            </label>
            <input
              value={loomLink}
              onChange={(e) => setLoomLink(e.target.value)}
              className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--fg-secondary)]">
              Agency Name
            </label>
            <input
              value={agencyName}
              onChange={(e) => setAgencyName(e.target.value)}
              className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--fg)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Document Workspace */}
      <section className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5">
          <div className="flex items-center gap-1 overflow-x-auto">
            {docTabs.map((tab) => {
              const isActive = activeDoc === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveDoc(tab.key)}
                  className={`relative whitespace-nowrap px-3 py-3 text-xs font-medium transition-colors ${
                    isActive
                      ? "text-[var(--fg)]"
                      : "text-[var(--fg-secondary)] hover:text-[var(--fg)]"
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span className="absolute inset-x-3 bottom-0 h-[2px] bg-[var(--fg)]" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 py-2">
            {activeDoc === "loom" && (
              <>
                <button
                  type="button"
                  onClick={() => copyText("loom", assets.loomScript)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
                >
                  {copiedKey === "loom" ? (
                    <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[var(--fg-secondary)]" />
                  )}
                  {copiedKey === "loom" ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => downloadMarkdown(`${host}-loom-script.md`, assets.loomScript)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--fg-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  .md
                </button>
              </>
            )}

            {activeDoc === "cold" && (
              <button
                type="button"
                onClick={() =>
                  copyText("cold", `Subject: ${assets.coldEmailSubject}\n\n${assets.coldEmailBody}`)
                }
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
              >
                {copiedKey === "cold" ? (
                  <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[var(--fg-secondary)]" />
                )}
                {copiedKey === "cold" ? "Copied Email" : "Copy Subject & Body"}
              </button>
            )}

            {activeDoc === "agency" && (
              <button
                type="button"
                onClick={() =>
                  copyText(
                    "agency",
                    `Subject: ${assets.agencyEmailSubject}\n\n${assets.agencyEmailBody}`,
                  )
                }
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
              >
                {copiedKey === "agency" ? (
                  <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[var(--fg-secondary)]" />
                )}
                {copiedKey === "agency" ? "Copied Pitch" : "Copy Subject & Body"}
              </button>
            )}

            {activeDoc === "report" && (
              <>
                <button
                  type="button"
                  onClick={() => copyText("report", assets.fullReportMarkdown)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
                >
                  {copiedKey === "report" ? (
                    <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[var(--fg-secondary)]" />
                  )}
                  {copiedKey === "report" ? "Copied" : "Copy Markdown"}
                </button>
                <button
                  type="button"
                  onClick={() => downloadMarkdown(`${host}-perf-report.md`, assets.fullReportMarkdown)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[var(--accent)] px-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .md
                </button>
              </>
            )}
          </div>
        </div>

        <div className="p-5">
          {activeDoc === "loom" && (
            <pre className="max-h-[560px] overflow-y-auto whitespace-pre-wrap rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-5 font-sans text-[13px] leading-relaxed text-[var(--fg)]">
              {assets.loomScript}
            </pre>
          )}

          {activeDoc === "cold" && (
            <div className="space-y-3">
              <div className="flex items-baseline gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-xs">
                <span className="shrink-0 font-medium text-[var(--fg-muted)]">Subject</span>
                <span className="font-medium text-[var(--fg)]">{assets.coldEmailSubject}</span>
              </div>
              <pre className="whitespace-pre-wrap rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-5 font-sans text-[13px] leading-relaxed text-[var(--fg)]">
                {assets.coldEmailBody}
              </pre>
            </div>
          )}

          {activeDoc === "agency" && (
            <div className="space-y-3">
              <div className="flex items-baseline gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-xs">
                <span className="shrink-0 font-medium text-[var(--fg-muted)]">Subject</span>
                <span className="font-medium text-[var(--fg)]">{assets.agencyEmailSubject}</span>
              </div>
              <pre className="whitespace-pre-wrap rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-5 font-sans text-[13px] leading-relaxed text-[var(--fg)]">
                {assets.agencyEmailBody}
              </pre>
            </div>
          )}

          {activeDoc === "report" && (
            <pre className="max-h-[560px] overflow-y-auto whitespace-pre-wrap rounded-md border border-[var(--border)] bg-[var(--code-bg)] p-5 font-mono text-xs leading-relaxed text-[var(--code-fg)]">
              {assets.fullReportMarkdown}
            </pre>
          )}
        </div>
      </section>
    </div>
  );
}
