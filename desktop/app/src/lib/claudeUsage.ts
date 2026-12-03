"use client";

import { useEffect, useState } from "react";

/** Claude plan usage as reported by Claude Code with each Mosaic AI request (see claude-cli-server.cjs). */
export type UsageWindow = { utilization: number; resetsAt: number | null };
export type ClaudeUsage = { status: string; limitType: string | null; fiveHour: UsageWindow | null; sevenDay: UsageWindow | null; observedAt: number };

type Bridge = {
  getClaudeUsage?: () => Promise<ClaudeUsage | null>;
  refreshClaudeUsage?: () => Promise<ClaudeUsage | null>;
  onClaudeUsage?: (listener: (usage: ClaudeUsage) => void) => () => void;
};

function bridge() {
  return typeof window === "undefined" ? undefined : (window as Window & { mosaicDesktop?: Bridge }).mosaicDesktop;
}

export type UsageLevel = "ok" | "warn" | "high" | "reset";

/** Percent for display, or null when the window has reset since the reading (it starts again from 0). */
export function windowPercent(window: UsageWindow | null, now = Date.now()): number | null {
  if (!window) return null;
  if (window.resetsAt && window.resetsAt <= now) return null;
  return Math.round(window.utilization * 100);
}

export function usageLevel(window: UsageWindow | null, now = Date.now()): UsageLevel {
  const percent = windowPercent(window, now);
  if (percent === null) return "reset";
  if (percent >= 90) return "high";
  if (percent >= 75) return "warn";
  return "ok";
}

export function formatReset(resetsAt: number | null, now = Date.now()) {
  if (!resetsAt) return "unknown";
  const date = new Date(resetsAt);
  const sameDay = date.toDateString() === new Date(now).toDateString();
  return sameDay
    ? date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : date.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatAsOf(observedAt: number, now = Date.now()) {
  const minutes = Math.round((now - observedAt) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(observedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Short label such as "5h 15% · week 21%" ("5h reset" after the window resets). */
export function usageLabel(usage: ClaudeUsage, now = Date.now()) {
  const part = (name: string, window: UsageWindow | null) => {
    if (!window) return "";
    const percent = windowPercent(window, now);
    return percent === null ? `${name} reset` : `${name} ${percent}%`;
  };
  return [part("5h", usage.fiveHour), part("week", usage.sevenDay)].filter(Boolean).join(" · ");
}

/** The latest reading; updates after each Mosaic AI request or a Refresh (see refreshClaudeUsage). */
export function useClaudeUsage() {
  const [usage, setUsage] = useState<ClaudeUsage | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    const desktop = bridge();
    desktop?.getClaudeUsage?.().then((value) => { if (active && value) setUsage(value); }).catch(() => {});
    const unsubscribe = desktop?.onClaudeUsage?.((value) => setUsage(value));
    // Refresh "as of" and reset states once a minute (local only).
    const timer = window.setInterval(() => setTick((value) => value + 1), 60_000);
    return () => { active = false; unsubscribe?.(); window.clearInterval(timer); };
  }, []);
  return usage;
}


/** Asks Claude Code for a fresh reading (one tiny Haiku request; at most once a minute). */
export async function refreshClaudeUsage() {
  const desktop = bridge();
  if (!desktop?.refreshClaudeUsage) throw new Error("Refresh works in the desktop app only.");
  return desktop.refreshClaudeUsage();
}
