"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { refreshClaudeUsage } from "@/lib/claudeUsage";

/** Gets a fresh Claude plan reading. The new numbers arrive through useClaudeUsage(). */
export function ClaudeUsageRefreshButton({ className = "" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = async () => {
    setBusy(true);
    setError("");
    try { await refreshClaudeUsage(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not refresh."); } finally { setBusy(false); }
  };
  return <span className={`inline-flex items-center gap-2 ${className}`}>
    <button type="button" onClick={() => void refresh()} disabled={busy} title="Sends one tiny Claude request to get the latest numbers (uses very little of your plan)" className="inline-flex min-h-7 items-center gap-1.5 border border-vscode-border px-2 text-[11px] font-semibold hover:bg-vscode-hover disabled:opacity-60">
      <RefreshCw size={12} className={busy ? "animate-spin" : ""} /> {busy ? "Refreshing…" : "Refresh"}
    </button>
    {error && <span role="alert" className="text-[11px] text-red-400">{error}</span>}
  </span>;
}
