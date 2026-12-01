"use client";

import { Sparkles } from "lucide-react";
import { formatAsOf, formatReset, usageLabel, usageLevel, useClaudeUsage, windowPercent, type ClaudeUsage } from "@/lib/claudeUsage";

const DOT = { ok: "bg-emerald-400", warn: "bg-amber-400", high: "bg-red-500", reset: "bg-emerald-400" } as const;

export function usageTooltip(usage: ClaudeUsage, now = Date.now()) {
  const line = (name: string, window: ClaudeUsage["fiveHour"]) => {
    if (!window) return "";
    const percent = windowPercent(window, now);
    return percent === null ? `${name}: reset since the last reading` : `${name}: ${percent}% used, resets ${formatReset(window.resetsAt, now)}`;
  };
  return [
    "Claude plan usage (whole account, not only Mosaic)",
    line("5-hour limit", usage.fiveHour),
    line("Weekly limit", usage.sevenDay),
    `As of ${formatAsOf(usage.observedAt, now)} (updates after each Mosaic AI request)`,
  ].filter(Boolean).join("\n");
}

/** Status bar: "Claude 5h 15% · week 21%" with a coloured dot (amber from 75%, red from 90%). */
export function ClaudeUsageIndicator() {
  const usage = useClaudeUsage();
  if (!usage) return <span className="hidden items-center gap-1 md:inline-flex" title="Claude usage appears after the first AI request"><Sparkles size={12} /> Claude</span>;
  const level = [usageLevel(usage.fiveHour), usageLevel(usage.sevenDay)].includes("high") ? "high" : [usageLevel(usage.fiveHour), usageLevel(usage.sevenDay)].includes("warn") ? "warn" : "ok";
  return <span className="hidden items-center gap-1.5 md:inline-flex" title={usageTooltip(usage)} aria-label={`Claude usage: ${usageLabel(usage)}`}>
    <Sparkles size={12} />
    <span className={`h-1.5 w-1.5 rounded-full ${DOT[level]}`} aria-hidden="true" />
    <span className="tabular-nums">Claude {usageLabel(usage)}</span>
  </span>;
}
