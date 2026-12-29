"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Database,
  DollarSign,
  ExternalLink,
  Gauge,
  KeyRound,
  Loader2,
  Monitor,
  Search,
  Settings,
  Smartphone,
  Video,
  X,
  Zap,
} from "lucide-react";
import type { AuditResult, ProspectRecord, Strategy } from "@/lib/audit/types";
import {
  deleteLocalProspect,
  loadLocalProspects,
  mergeProspectLists,
  saveLocalProspects,
  updateLocalProspect,
  upsertLocalProspectFromAudit,
} from "@/lib/storage/client-prospects";
import { AuditResultsView } from "./AuditResultsView";
import { ProspectTracker } from "./ProspectTracker";
import { RoiProposalBuilder } from "./RoiProposalBuilder";
import { TeardownStudio } from "./TeardownStudio";

type TabId = "audit" | "prospects" | "teardown" | "proposal";

const SAMPLE_URLS = [
  { label: "nextjs.org", url: "https://nextjs.org" },
  { label: "vercel.com", url: "https://vercel.com" },
  { label: "cal.com", url: "https://cal.com" },
  { label: "supabase.com", url: "https://supabase.com" },
];

export function WorkbenchApp() {
  const [activeTab, setActiveTab] = useState<TabId>("audit");
  const [urlInput, setUrlInput] = useState("https://nextjs.org");
  const [strategy, setStrategy] = useState<Strategy>("mobile");
  const [skipPsi, setSkipPsi] = useState(false);

  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [currentAudit, setCurrentAudit] = useState<AuditResult | null>(null);

  const [prospects, setProspects] = useState<ProspectRecord[]>([]);
  const [selectedProspectForProposal, setSelectedProspectForProposal] =
    useState<ProspectRecord | null>(null);
  const [savingProspect, setSavingProspect] = useState(false);
  const [savedProspect, setSavedProspect] = useState(false);

  // Settings (persisted in localStorage)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [psiApiKey, setPsiApiKey] = useState("");
  const [consultantName, setConsultantName] = useState("");

  useEffect(() => {
    try {
      const savedKey = localStorage.getItem("nextperf_google_api_key") || "";
      const savedName = localStorage.getItem("nextperf_consultant_name") || "";
      setPsiApiKey(savedKey);
      setConsultantName(savedName);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const loadProspects = useCallback(async () => {
    const localList = loadLocalProspects();
    setProspects(localList);

    try {
      const res = await fetch("/api/prospects");
      if (res.ok) {
        const data = (await res.json()) as { prospects?: ProspectRecord[] };
        const serverList = Array.isArray(data.prospects) ? data.prospects : [];
        if (serverList.length > 0) {
          const merged = mergeProspectLists(localList, serverList);
          saveLocalProspects(merged);
          setProspects(merged);
        }
      }
    } catch {
      // Offline / serverless mode — browser localStorage remains source of truth
    }
  }, []);

  useEffect(() => {
    loadProspects();
  }, [loadProspects]);

  const handleSaveSettings = () => {
    try {
      localStorage.setItem("nextperf_google_api_key", psiApiKey.trim());
      localStorage.setItem("nextperf_consultant_name", consultantName.trim());
    } catch {
      // Ignore
    }
    setSettingsOpen(false);
  };

  const handleRunAudit = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? urlInput).trim();
    if (!target) return;
    if (overrideUrl) setUrlInput(overrideUrl);

    setLoadingAudit(true);
    setAuditError(null);
    setSavedProspect(false);

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: target,
          strategy,
          psiApiKey: psiApiKey.trim() || undefined,
          skipPsi,
          saveToProspects: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuditError(data.error || "Audit failed.");
      } else {
        setCurrentAudit(data as AuditResult);
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : "Network error during audit.");
    } finally {
      setLoadingAudit(false);
    }
  };

  const handleSaveToProspects = async (audit: AuditResult) => {
    setSavingProspect(true);
    try {
      const updated = upsertLocalProspectFromAudit(audit);
      setProspects(updated);
      setSavedProspect(true);

      // Best-effort sync to local JSON when running locally (gracefully no-ops on Vercel)
      await fetch("/api/prospects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audit }),
      }).catch(() => {});
    } finally {
      setSavingProspect(false);
    }
  };

  const handleUpdateProspect = async (id: string, updates: Partial<ProspectRecord>) => {
    const updated = updateLocalProspect(id, updates);
    setProspects(updated);

    await fetch("/api/prospects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, updates }),
    }).catch(() => {});
  };

  const handleDeleteProspect = async (id: string) => {
    const updated = deleteLocalProspect(id);
    setProspects(updated);

    await fetch(`/api/prospects?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => {});
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white">
                  NextPerf Workbench
                </span>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400">
                  CWV + Next.js
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Performance Engineering Audit, Prospecting & Rescue Proposal Studio
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1">
            {(
              [
                ["audit", "Site Audit", Gauge],
                ["prospects", `Prospects (${prospects.length})`, Database],
                ["teardown", "Teardown & Outreach", Video],
                ["proposal", "ROI & Proposal", DollarSign],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === id
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 border border-transparent"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/screen"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-zinc-700 hover:text-white"
              title="Open Public Lead-Magnet CWV Screener"
            >
              <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
              Public Screener
            </Link>
            <button
              onClick={() => setSettingsOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                psiApiKey
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700"
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              {psiApiKey ? "API Key Active" : "API Key"}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeTab === "audit" && (
          <div className="space-y-6">
            {/* URL Audit Bar */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRunAudit();
                }}
                className="flex flex-col gap-3 md:flex-row"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://target-nextjs-site.com"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-2.5 pl-10 pr-4 font-mono text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-zinc-700 bg-zinc-950 p-1">
                    <button
                      type="button"
                      onClick={() => setStrategy("mobile")}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                        strategy === "mobile"
                          ? "bg-zinc-800 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      Mobile
                    </button>
                    <button
                      type="button"
                      onClick={() => setStrategy("desktop")}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                        strategy === "desktop"
                          ? "bg-zinc-800 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" />
                      Desktop
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loadingAudit || !urlInput.trim()}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {loadingAudit ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Auditing...
                      </>
                    ) : (
                      <>
                        <Activity className="h-4 w-4" />
                        Run Audit
                      </>
                    )}
                  </button>
                </div>
              </form>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-zinc-500">Quick test:</span>
                  {SAMPLE_URLS.map((s) => (
                    <button
                      key={s.url}
                      type="button"
                      onClick={() => handleRunAudit(s.url)}
                      disabled={loadingAudit}
                      className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-zinc-400">
                  <input
                    type="checkbox"
                    checked={skipPsi}
                    onChange={(e) => setSkipPsi(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-900"
                  />
                  Instant mode (Live HTTP + Next.js + CrUX only; skip ~15s Lighthouse run)
                </label>
              </div>

              {auditError && (
                <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                  {auditError}
                </div>
              )}
            </div>

            {/* Results or Empty State */}
            {currentAudit ? (
              <AuditResultsView
                audit={currentAudit}
                onSaveToProspects={handleSaveToProspects}
                onOpenTeardown={(a) => {
                  setCurrentAudit(a);
                  setActiveTab("teardown");
                }}
                onOpenProposal={(a) => {
                  setCurrentAudit(a);
                  setSelectedProspectForProposal(null);
                  setActiveTab("proposal");
                }}
                savingProspect={savingProspect}
                savedProspect={savedProspect}
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
                  <div className="mb-2 inline-flex rounded-lg bg-emerald-500/10 p-2 text-emerald-400">
                    <Gauge className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-white">
                    1. CrUX Field + LCP 4-Subparts
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    Combines 28-day Chrome UX field data with Lighthouse lab diagnostics and splits
                    LCP into TTFB, Resource Load Delay, Resource Load Duration, and Element Render
                    Delay.
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
                  <div className="mb-2 inline-flex rounded-lg bg-sky-500/10 p-2 text-sky-400">
                    <Zap className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-white">
                    2. Next.js Deep Architecture Inspector
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    Detects App Router vs Pages Router, measures <code>__NEXT_DATA__</code> &amp;
                    RSC <code>__next_f</code> serialization bloat, inspects edge cache headers,
                    flags INP-heavy third-party scripts, and audits images/fonts — zero API key
                    required.
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
                  <div className="mb-2 inline-flex rounded-lg bg-amber-500/10 p-2 text-amber-400">
                    <Video className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-white">
                    3. ICE Matrix → Loom → 3-Option Proposal
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    Ranks top 3 fixes by <code>Impact × Confidence ÷ Effort</code>, drafts your
                    5-minute Loom teardown &amp; cold outreach, and builds the ROI proposal table.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "prospects" && (
          <ProspectTracker
            prospects={prospects}
            onRefresh={loadProspects}
            onSelectAudit={(audit) => {
              setCurrentAudit(audit);
              setUrlInput(audit.normalizedUrl);
              setActiveTab("audit");
            }}
            onOpenTeardown={(audit) => {
              setCurrentAudit(audit);
              setActiveTab("teardown");
            }}
            onOpenProposal={(prospect) => {
              setSelectedProspectForProposal(prospect);
              if (prospect.latestAudit) setCurrentAudit(prospect.latestAudit);
              setActiveTab("proposal");
            }}
            onUpdateProspect={handleUpdateProspect}
            onDeleteProspect={handleDeleteProspect}
            psiApiKey={psiApiKey}
            strategy={strategy}
          />
        )}

        {activeTab === "teardown" && (
          <TeardownStudio audit={currentAudit} consultantName={consultantName} />
        )}

        {activeTab === "proposal" && (
          <RoiProposalBuilder audit={currentAudit} prospect={selectedProspectForProposal} />
        )}
      </main>

      {/* Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-white">Workbench Settings</h3>
              </div>
              <button
                onClick={() => setSettingsOpen(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div>
                <label className="mb-1 block font-medium text-zinc-300">
                  Google PageSpeed Insights / CrUX API Key (Optional)
                </label>
                <input
                  type="password"
                  value={psiApiKey}
                  onChange={(e) => setPsiApiKey(e.target.value)}
                  placeholder="AIza..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                  Free from Google Cloud Console (enable <em>PageSpeed Insights API</em> and{" "}
                  <em>Chrome UX Report API</em>). Stored only in your browser{" "}
                  <code>localStorage</code> (or set <code>GOOGLE_PSI_API_KEY</code> in{" "}
                  <code>.env.local</code>).
                </p>
              </div>

              <div>
                <label className="mb-1 block font-medium text-zinc-300">
                  Your Name (for Teardown &amp; Outreach Signatures)
                </label>
                <input
                  type="text"
                  value={consultantName}
                  onChange={(e) => setConsultantName(e.target.value)}
                  placeholder="e.g., Arun"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveSettings}
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                Save Settings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
