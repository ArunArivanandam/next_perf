import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NextPerf Workbench — Next.js Performance Engineering & CWV Audit Studio",
  description:
    "Audit Next.js websites with 28-day CrUX field data, LCP 4-subpart breakdowns, RSC/hydration inspection, ranked ICE root causes, Loom teardown scripts, and ROI proposals.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
