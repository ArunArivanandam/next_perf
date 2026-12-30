"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Loader2,
  Monitor,
  Settings2,
  Smartphone,
  X,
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
import { ThemeToggle } from "./ThemeToggle";

type TabId = "audit" | "prospects" | "teardown" | "proposal";

const SAMPLE_URLS = [
  { label: "gapdeck.com", url: "https://gapdeck.com" },
  { label: "vercel.com", url: "https://vercel.com" },
  { label: "nextjs.org", url: "https://nextjs.org" },
  { label: "supabase.com", url: "https://supabase.com" },
];

function BrandMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[var(--fg)]"
    >
      <rect x="2" y="2" width="16" height="16" rx="3.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M6.5 13.5V6.5L13.5 13.5V6.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WorkbenchApp() {
  const [activeTab, setActiveTab] = useState<TabId>("audit");
  const [urlInput, setUrlInput] = useState("https://gapdeck.com");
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

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen]);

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

  const navItems: Array<{ id: TabId; label: string; count?: number }> = [
    { id: "audit", label: "Audit" },
    { id: "prospects", label: "Prospects", count: prospects.length },
    { id: "teardown", label: "Teardown" },
    { id: "proposal", label: "Proposal" },
  ];

  const recentAuditedProspects = prospects.filter((p) => p.latestAudit).slice(0, 5);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className="flex items-center gap-2.5 text-left"
            >
              <BrandMark />
              <span className="text-sm font-semibold tracking-[-0.02em] text-[var(--fg)]">
                NextPerf
              </span>
            </button>

            <nav className="flex items-center gap-1" aria-label="Primary">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`relative flex h-14 items-center gap-1.5 px-3 text-[13px] font-medium transition-colors ${
                      isActive
                        ? "text-[var(--fg)]"
                        : "text-[var(--fg-secondary)] hover:text-[var(--fg)]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.count !== undefined && item.count > 0 && (
                      <span className="tabular rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-secondary)]">
                        {item.count}
                      </span>
                    )}
                    {isActive && (
                      <span className="absolute inset-x-3 bottom-0 h-[2px] bg-[var(--fg)]" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/screen"
              className="hidden items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] sm:inline-flex"
              title="Open Public CWV Screener"
            >
              Screener
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--fg-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  psiApiKey ? "bg-[var(--ok)]" : "bg-[var(--border-strong)]"
                }`}
              />
              <Settings2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{psiApiKey ? "API Active" : "Settings"}</span>
            </button>

            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {activeTab === "audit" && (
          <div className="space-y-8">
            {/* Command-Style Audit Input */}
            <section>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRunAudit();
                }}
                className="flex flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors focus-within:border-[var(--border-strong)] md:flex-row md:items-center"
              >
                <div className="flex flex-1 items-center px-3.5">
                  <span className="mr-2 select-none font-mono text-xs text-[var(--fg-muted)]">
                    URL
                  </span>
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://target-site.com"
                    aria-label="Target URL"
                    className="h-11 w-full bg-transparent font-mono text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] px-2.5 py-2 md:border-l md:border-t-0 md:py-1.5">
                  <div
                    className="inline-flex rounded-md bg-[var(--surface-subtle)] p-0.5"
                    role="group"
                    aria-label="Device strategy"
                  >
                    <button
                      type="button"
                      onClick={() => setStrategy("mobile")}
                      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        strategy === "mobile"
                          ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                          : "text-[var(--fg-secondary)] hover:text-[var(--fg)]"
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      Mobile
                    </button>
                    <button
                      type="button"
                      onClick={() => setStrategy("desktop")}
                      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        strategy === "desktop"
                          ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                          : "text-[var(--fg-secondary)] hover:text-[var(--fg)]"
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" />
                      Desktop
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loadingAudit || !urlInput.trim()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
                  >
                    {loadingAudit ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Auditing
                      </>
                    ) : (
                      <>
                        Run Audit
                        <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </form>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 px-0.5 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-[var(--fg-muted)]">Examples:</span>
                  {SAMPLE_URLS.map((s) => (
                    <button
                      key={s.url}
                      type="button"
                      onClick={() => handleRunAudit(s.url)}
                      disabled={loadingAudit}
                      className="font-mono text-[11px] text-[var(--fg-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--fg)] hover:decoration-[var(--fg)] disabled:opacity-40"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-[var(--fg-secondary)]">
                  <input
                    type="checkbox"
                    checked={skipPsi}
                    onChange={(e) => setSkipPsi(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                  />
                  <span>Skip Lighthouse lab run (HTTP + Next.js + CrUX only)</span>
                </label>
              </div>

              {auditError && (
                <div className="mt-3 rounded-md border border-[var(--bad-border)] bg-[var(--bad-bg)] px-3.5 py-2.5 text-xs text-[var(--bad)]">
                  {auditError}
                </div>
              )}
            </section>

            {/* Results or Minimal Spec Empty State */}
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
              <div className="space-y-6">
                <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
                  <div className="border-b border-[var(--border)] px-5 py-4">
                    <h1 className="text-base font-semibold tracking-[-0.02em] text-[var(--fg)]">
                      Next.js Performance Diagnostic
                    </h1>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--fg-secondary)]">
                      Enter a production URL to inspect real-user Core Web Vitals, break down LCP
                      into its four timing phases, measure serialized hydration payloads, and rank
                      engineering fixes.
                    </p>
                  </div>

                  <div className="grid divide-y divide-[var(--border)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
                    {[
                      {
                        step: "01",
                        title: "28-Day Field Telemetry",
                        desc: "Pulls Chrome UX Report p75 distributions for LCP, INP, CLS, and TTFB alongside synthetic Lighthouse lab metrics.",
                      },
                      {
                        step: "02",
                        title: "LCP 4-Phase Attribution",
                        desc: "Isolates TTFB, resource load delay, load duration, and element render delay to pinpoint the dominant bottleneck.",
                      },
                      {
                        step: "03",
                        title: "Next.js Runtime Inspection",
                        desc: "Detects App vs Pages Router, __NEXT_DATA__ and __next_f bloat, cache headers, blocking scripts, images, and fonts.",
                      },
                      {
                        step: "04",
                        title: "ICE Priority & Deliverables",
                        desc: "Scores findings by Impact, Confidence, and Effort, then generates teardown scripts and ROI proposals.",
                      },
                    ].map((item) => (
                      <div key={item.step} className="p-5">
                        <div className="font-mono text-[11px] text-[var(--fg-muted)]">
                          {item.step}
                        </div>
                        <h2 className="mt-2 text-[13px] font-semibold text-[var(--fg)]">
                          {item.title}
                        </h2>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-secondary)]">
                          {item.desc}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {recentAuditedProspects.length > 0 && (
                  <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
                    <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                      <span className="text-xs font-medium text-[var(--fg-secondary)]">
                        Recent Saved Audits
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab("prospects")}
                        className="text-xs text-[var(--fg-secondary)] hover:text-[var(--fg)]"
                      >
                        View all ({prospects.length})
                      </button>
                    </div>
                    <div className="divide-y divide-[var(--border)]">
                      {recentAuditedProspects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            if (p.latestAudit) {
                              setCurrentAudit(p.latestAudit);
                              setUrlInput(p.latestAudit.normalizedUrl);
                            }
                          }}
                          className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-[var(--surface-hover)]"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-[var(--fg)]">
                              {p.companyName}
                            </div>
                            <div className="truncate font-mono text-[11px] text-[var(--fg-muted)]">
                              {p.origin}
                            </div>
                          </div>
                          <div className="tabular flex shrink-0 items-center gap-4 font-mono text-xs text-[var(--fg-secondary)]">
                            <span>
                              LCP{" "}
                              {p.p75LcpMs !== null
                                ? p.p75LcpMs >= 1000
                                  ? `${(p.p75LcpMs / 1000).toFixed(2)}s`
                                  : `${Math.round(p.p75LcpMs)}ms`
                                : "—"}
                            </span>
                            <span className="text-[var(--fg-muted)]">{p.opportunityGrade}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <h3 className="text-sm font-semibold text-[var(--fg)]">Workbench Settings</h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="rounded p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <div>
                <label className="mb-1.5 block font-medium text-[var(--fg)]">
                  Google PageSpeed Insights / CrUX API Key
                </label>
                <input
                  type="password"
                  value={psiApiKey}
                  onChange={(e) => setPsiApiKey(e.target.value)}
                  placeholder="AIza..."
                  className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--fg-secondary)]">
                  Optional. Enable <em>PageSpeed Insights API</em> and{" "}
                  <em>Chrome UX Report API</em> in Google Cloud Console. Stored locally in your
                  browser, or configure <code className="text-[var(--fg)]">GOOGLE_PSI_API_KEY</code>{" "}
                  in <code className="text-[var(--fg)]">.env.local</code>.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-[var(--fg)]">
                  Your Name
                </label>
                <input
                  type="text"
                  value={consultantName}
                  onChange={(e) => setConsultantName(e.target.value)}
                  placeholder="Used in teardown scripts and outreach signatures"
                  className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--fg-secondary)] hover:text-[var(--fg)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveSettings}
                className="rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
