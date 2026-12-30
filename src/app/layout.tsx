import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NextPerf — Next.js Core Web Vitals & Performance Workbench",
  description:
    "Audit Next.js websites with 28-day CrUX field telemetry, LCP 4-subpart attribution, RSC/hydration inspection, ranked root causes, teardown scripts, and ROI proposals.",
};

const themeInitScript = `
(function() {
  try {
    var stored = localStorage.getItem('nextperf_theme');
    if (stored === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (stored === 'light') {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-[var(--bg)] text-[var(--fg)] antialiased selection:bg-[var(--fg)] selection:text-[var(--bg)]">
        {children}
      </body>
    </html>
  );
}
