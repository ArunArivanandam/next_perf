"use client";

import React, { useEffect, useRef, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const toggle = () => {
    const root = document.documentElement;
    const next = !dark;
    setDark(next);

    root.classList.add("theme-transition");
    if (next) {
      root.classList.add("dark");
      try {
        localStorage.setItem("nextperf_theme", "dark");
      } catch {
        // ignore
      }
    } else {
      root.classList.remove("dark");
      try {
        localStorage.setItem("nextperf_theme", "light");
      } catch {
        // ignore
      }
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      root.classList.remove("theme-transition");
      timerRef.current = null;
    }, 260);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className="relative inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-md border border-line bg-surface text-ink-secondary transition-colors duration-200 hover:border-line-strong hover:text-ink"
    >
      <Moon className="h-3.5 w-3.5 rotate-0 scale-100 opacity-100 transition-all duration-200 ease-out dark:-rotate-90 dark:scale-75 dark:opacity-0" />
      <Sun className="absolute h-3.5 w-3.5 rotate-90 scale-75 opacity-0 transition-all duration-200 ease-out dark:rotate-0 dark:scale-100 dark:opacity-100" />
    </button>
  );
}
