# NextPerf — Next.js Core Web Vitals & Performance Workbench

A full-stack performance auditing workbench built for diagnosing Core Web Vitals bottlenecks on Next.js websites. NextPerf combines **28-day Chrome UX Report (CrUX) field telemetry**, **PageSpeed Insights / Lighthouse lab diagnostics**, and **direct HTTP/HTML Next.js architecture inspection** into ranked root causes, interactive deep-dive panels, a prospect tracker, and outreach/teardown script generation.

---

## Features

### 1. Audit Workbench (`/`)
Runs live Next.js inspection, CrUX API (primary + alternate form factor), CrUX History API, and PageSpeed Insights v5 in parallel:
- **Core Web Vitals & Field Telemetry**: 28-day p75 LCP, INP, CLS, TTFB, FCP, and RTT distributions, plus Mobile vs. Desktop CrUX comparison and historical trend deltas.
- **LCP 4-Subpart Attribution**: Breaks down Largest Contentful Paint into *TTFB*, *Resource Load Delay*, *Resource Load Duration*, and *Element Render Delay* to pinpoint the dominant bottleneck.
- **Next.js Architecture & Payload Inspection**:
  - Detects App Router vs. Pages Router and hosting/CDN layer (Vercel, Cloudflare, AWS/CloudFront, Netlify).
  - Measures live TTFB and inspects caching headers (`x-vercel-cache`, `x-nextjs-cache`, `cache-control`).
  - Sizes serialized hydration payloads (`__NEXT_DATA__` vs. RSC `__next_f` flight streams).
  - Audits images, font display behavior, and fingerprints third-party scripts (GTM, Segment, Intercom, HubSpot, Meta Pixel, Hotjar, FullStory, Optimizely, etc.) with INP risk ratings.
- **Deep-Dive Diagnostic Panels**:
  - 7-stage audit checklist (`Field → Lab → Network → Bundle → Render → Server → Data`)
  - Bottleneck triage & Field-vs-Lab discrepancy analysis
  - Interactive network waterfall, critical request chain, and preconnect opportunities
  - Main-thread long tasks, third-party blocking time, DOM tree metrics, BFCache failures, and unused/duplicated/legacy JS & CSS breakdown
- **Fast Live Inspection Mode**: Optional toggle to skip PageSpeed Insights (`skipPsi`) for rapid HTML/header/payload screening.

### 2. Prospect Tracker
- Save audited sites, batch-screen lists of URLs (comma- or newline-separated), and re-audit existing prospects.
- Tracks baseline vs. latest audit deltas, opportunity grades, and outreach pipeline stages (`New`, `Profiled`, `Teardown Sent`, `Follow-up #1`, `Follow-up #2`, `Replied`, `Call Booked`, `Client`).
- Filter (`All`, `Next.js`, `Failing CWV`, `Prime`), sort by LCP / INP / TTFB / recency, and export to CSV.

### 3. Teardown Studio
Automatically generates telemetry-backed deliverables from any loaded audit:
- **5-Minute Loom Teardown Script** (structured walkthrough with timestamps and DevTools talking points)
- **Cold Outreach Email** & **Agency Pitch Email**
- **Full Diagnostic Markdown Report** (copy to clipboard or download as `.md`)

### 4. Public CWV Screener (`/screen`)
A streamlined standalone screening view for quickly checking a production URL's Health Score, LCP, INP/TBT, CLS, Server TTFB, and Top 3 root causes with fix directions.

---

## Tech Stack

- **Framework**: Next.js 15 (App Router) + React 19
- **Language**: TypeScript 5
- **Styling**: Tailwind CSS v4 (with persisted light/dark theme toggle)
- **HTML Inspection**: Cheerio
- **Icons**: Lucide React

---

## Getting Started

### Prerequisites

- Node.js 20+ and npm

### Installation

```bash
npm install
```

### Environment Variables (Optional, Recommended)

Copy `.env.example` to `.env.local` and add a free Google API key from [Google Cloud Credentials](https://console.cloud.google.com/apis/credentials) with **PageSpeed Insights API** and **Chrome UX Report API** enabled:

```bash
cp .env.example .env.local
```

```env
GOOGLE_PSI_API_KEY=your_google_api_key
GOOGLE_CRUX_API_KEY=your_google_api_key
```

> **Note:** You can also enter a Google API key and consultant name directly in the in-app **Settings** modal (persisted in `localStorage`). Without a key, live HTTP/Next.js inspection still runs and PageSpeed Insights works within unauthenticated quota limits, while direct CrUX API queries require a key.

### Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the full workbench, or [http://localhost:3000/screen](http://localhost:3000/screen) for the public screener.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the production bundle |
| `npm run start` | Start the production server |
| `npm run lint` | Run Next.js ESLint checks |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |

---

## API Routes

### `POST /api/audit`
Runs a full audit for a target URL.

```json
{
  "url": "https://example.com",
  "strategy": "mobile",
  "psiApiKey": "optional-override",
  "cruxApiKey": "optional-override",
  "skipPsi": false,
  "saveToProspects": false
}
```

### `/api/prospects`
- `GET` — List saved prospects and active storage backend (`local-json` or `browser-localStorage`).
- `POST` — Save or upsert a prospect from an `{ audit }` or `{ prospect }` payload.
- `PATCH` — Update prospect metadata (`{ id, updates }`).
- `DELETE?id=<id>` — Remove a prospect by ID or origin.

---

## Project Structure

```text
├── data/                         # Local JSON storage (prospects.json, gitignored)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── audit/route.ts    # Full audit orchestration endpoint
│   │   │   └── prospects/route.ts# Prospect CRUD endpoint
│   │   ├── screen/page.tsx       # Standalone public CWV screener
│   │   ├── globals.css           # Tailwind v4 styles & theme tokens
│   │   ├── layout.tsx            # Root layout, Geist fonts & theme init
│   │   └── page.tsx              # Workbench entry page
│   ├── components/
│   │   ├── WorkbenchApp.tsx      # Main tabbed workbench & settings modal
│   │   ├── AuditResultsView.tsx  # Primary audit summary & findings view
│   │   ├── AuditDeepDivePanels.tsx # Checklist, waterfall, CrUX history & triage panels
│   │   ├── ProspectTracker.tsx   # Batch screener, CRM pipeline & CSV export
│   │   ├── TeardownStudio.tsx    # Loom script, emails & Markdown report studio
│   │   └── ThemeToggle.tsx       # Light/dark theme switcher
│   └── lib/
│       ├── audit/
│       │   ├── index.ts          # Parallel audit runner (runFullAudit)
│       │   ├── google-apis.ts    # PSI v5, CrUX & CrUX History API clients
│       │   ├── nextjs-inspector.ts # Live HTTP/HTML/RSC/3P inspector
│       │   ├── diagnostics.ts    # Scoring, LCP subparts, triage & checklist
│       │   ├── teardown.ts       # Loom/email/Markdown report generator
│       │   └── types.ts          # Shared audit & prospect TypeScript types
│       └── storage/
│           ├── prospects.ts      # Server-side JSON file persistence
│           └── client-prospects.ts # Browser localStorage sync & fallback
├── .env.example
├── next.config.ts
└── package.json
```

---

## Deployment Notes

- **Serverless Storage Fallback**: Locally, prospects are saved to `data/prospects.json` and synced with browser `localStorage`. On read-only serverless platforms (Vercel / AWS Lambda), the API automatically detects the environment and relies on browser `localStorage` without failing writes.
- **Function Timeout**: `/api/audit` exports `maxDuration = 60` to accommodate PageSpeed Insights response times.
