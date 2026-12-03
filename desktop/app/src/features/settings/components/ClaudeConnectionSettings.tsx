"use client";

import { useCallback, useEffect, useState } from "react";
import { ClaudeUsageRefreshButton } from "@/components/ClaudeUsageRefreshButton";
import { formatAsOf, formatReset, usageLevel, useClaudeUsage, windowPercent, type UsageWindow } from "@/lib/claudeUsage";
import { AlertTriangle, CheckCircle2, Download, LogIn, LogOut, RefreshCw, XCircle } from "lucide-react";

export type ClaudeStatus = {
  available: boolean;
  installed?: boolean;
  connected: boolean;
  email?: string | null;
  accountType?: string | null;
  planType?: string | null;
  error?: string;
};

type ClaudeBridge = {
  getCodexStatus: () => Promise<ClaudeStatus>;
  openClaudeTerminal?: (action: "install" | "sign-in") => Promise<boolean>;
  signOutClaude?: () => Promise<boolean>;
};

function bridge() {
  return (window as Window & { mosaicDesktop?: ClaudeBridge }).mosaicDesktop;
}

const DESKTOP_ONLY = "desktop-only";

export type ClaudeState = "desktop-only" | "checking" | "not-installed" | "error" | "signed-out" | "api" | "connected";

export function claudeState(status: ClaudeStatus | null): ClaudeState {
  if (!status) return "checking";
  if (status.error === DESKTOP_ONLY) return "desktop-only";
  if (status.connected) return status.accountType && status.accountType !== "claude.ai" ? "api" : "connected";
  if (status.available) return "signed-out";
  return status.installed ? "error" : "not-installed";
}

function planLabel(plan?: string | null) {
  if (!plan) return "Claude plan";
  return `Claude ${plan.charAt(0).toUpperCase()}${plan.slice(1)}`;
}

const button = "inline-flex items-center gap-1.5 border px-3 py-2 text-xs disabled:opacity-50";

const BAR = { ok: "bg-emerald-500", warn: "bg-amber-500", high: "bg-red-500", reset: "bg-emerald-500" } as const;

function UsageBar({ label, window }: { label: string; window: UsageWindow | null }) {
  if (!window) return null;
  const percent = windowPercent(window);
  return <div>
    <div className="flex justify-between text-[11px]"><span>{label}</span><span className="tabular-nums text-vscode-muted">{percent === null ? "reset" : `${percent}% · resets ${formatReset(window.resetsAt)}`}</span></div>
    <div className="mt-1 h-1.5 w-full bg-vscode-border" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0}>
      <div className={`h-full ${BAR[usageLevel(window)]}`} style={{ width: `${percent ?? 0}%` }} />
    </div>
  </div>;
}

/** Settings → Claude: shows whether Claude Code is installed and signed in, and helps the user do both. */
export function ClaudeConnectionSettings() {
  const [status, setStatus] = useState<ClaudeStatus | null>(null);
  const usage = useClaudeUsage();
  const [checking, setChecking] = useState(false);
  const [waiting, setWaiting] = useState<"install" | "sign-in" | null>(null);
  const [error, setError] = useState("");

  const check = useCallback(async () => {
    const desktop = bridge();
    if (!desktop) return;
    setChecking(true);
    try { setStatus(await desktop.getCodexStatus()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not check Claude Code."); }
    finally { setChecking(false); }
  }, []);

  useEffect(() => {
    let active = true;
    const desktop = bridge();
    const request = desktop ? desktop.getCodexStatus() : Promise.resolve<ClaudeStatus>({ available: false, connected: false, error: DESKTOP_ONLY });
    request.then((next) => { if (active) setStatus(next); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Could not check Claude Code."); });
    return () => { active = false; };
  }, []);

  // After a terminal window was opened, check again when the user comes back to Mosaic.
  useEffect(() => {
    if (!waiting) return;
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [waiting, check]);

  const state = claudeState(status);
  const showWaiting = waiting && state !== "connected" && state !== "api";

  const open = async (action: "install" | "sign-in") => {
    setError("");
    try {
      await bridge()?.openClaudeTerminal?.(action);
      setWaiting(action);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The window could not be opened.");
    }
  };

  const canOpen = Boolean(bridge()?.openClaudeTerminal);
  const canSignOut = Boolean(bridge()?.signOutClaude);

  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const signOut = async () => {
    setError("");
    setSigningOut(true);
    try {
      await bridge()?.signOutClaude?.();
      setConfirmSignOut(false);
      await check();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Claude Code could not sign out.");
    } finally {
      setSigningOut(false);
    }
  };

  return <section className="border border-vscode-border bg-vscode-panel p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold">Claude</h2>
        <p className="mt-1 max-w-2xl text-xs text-vscode-muted">Ask Echo, meeting minutes and the other AI features use Claude Code with your own Claude account (Pro or higher). There is no API key and no extra cost; usage counts toward your plan&apos;s limits.</p>
      </div>
      <button type="button" disabled={checking} onClick={() => void check()} className={`${button} border-vscode-border hover:bg-vscode-hover`}>
        <RefreshCw size={13} className={checking ? "animate-spin" : ""} /> Check again
      </button>
    </div>

    <div className="mt-4 border border-vscode-border bg-vscode-editor p-4" aria-live="polite">
      {state === "checking" && <p className="text-xs text-vscode-muted">Checking Claude Code…</p>}
      {state === "desktop-only" && <p className="text-xs text-vscode-muted">The Claude connection is available in the Mosaic desktop app.</p>}

      {state === "connected" && <div className="flex items-start gap-2">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-green-500" />
        <div>
          <p className="text-xs font-semibold">Connected{status?.email ? ` as ${status.email}` : ""}</p>
          <p className="mt-0.5 text-[11px] text-vscode-muted">{planLabel(status?.planType)} · AI features are ready.</p>
        </div>
      </div>}

      {state === "api" && <div className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-500" />
        <div>
          <p className="text-xs font-semibold">Signed in with an API account{status?.email ? ` (${status.email})` : ""}</p>
          <p className="mt-0.5 text-[11px] text-vscode-muted">This is billed per use, separately from a Claude plan. To use your Claude Pro plan instead, sign in again with your Claude account.</p>
          {canOpen && <button type="button" onClick={() => void open("sign-in")} className={`${button} mt-3 border-vscode-border hover:bg-vscode-hover`}><LogIn size={13} /> Sign in with Claude</button>}
        </div>
      </div>}

      {(state === "connected" || state === "api") && canSignOut && <div className="mt-3 border-t border-vscode-border pt-3">
        {!confirmSignOut
          ? <button type="button" onClick={() => setConfirmSignOut(true)} className={`${button} border-vscode-border hover:bg-vscode-hover`}><LogOut size={13} /> Disconnect account</button>
          : <div>
            <p className="text-xs font-semibold">Disconnect {status?.email || "this account"}?</p>
            <p className="mt-0.5 max-w-xl text-[11px] text-vscode-muted">This signs Claude Code out on this PC (also in the terminal). Your notes and chats stay. Afterwards, click Sign in with Claude to use a different account.</p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={signingOut} onClick={() => void signOut()} className={`${button} border-red-500/60 bg-red-500/10 text-red-500 hover:bg-red-500/20`}><LogOut size={13} /> {signingOut ? "Disconnecting…" : "Disconnect"}</button>
              <button type="button" disabled={signingOut} onClick={() => setConfirmSignOut(false)} className={`${button} border-vscode-border hover:bg-vscode-hover`}>Cancel</button>
            </div>
          </div>}
      </div>}

      {state === "signed-out" && <div className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-500" />
        <div>
          <p className="text-xs font-semibold">Claude Code is installed, but not signed in</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[11px] text-vscode-muted">
            <li>Click <strong>Sign in with Claude</strong>. A small window opens, then your browser.</li>
            <li>Sign in with your Claude account and click <strong>Authorize</strong>.</li>
            <li>Close the window and come back here. Mosaic checks again automatically.</li>
          </ol>
          {canOpen && <button type="button" onClick={() => void open("sign-in")} className={`${button} mt-3 border-vscode-accent bg-vscode-accent font-semibold text-white hover:brightness-110`}><LogIn size={13} /> Sign in with Claude</button>}
        </div>
      </div>}

      {state === "not-installed" && <div className="flex items-start gap-2">
        <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" />
        <div>
          <p className="text-xs font-semibold">Claude Code is not installed</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[11px] text-vscode-muted">
            <li>Click <strong>Install Claude Code</strong>. A window opens and runs Anthropic&apos;s official installer (about a minute).</li>
            <li>When it says Finished, close the window and come back here.</li>
            <li>Then click <strong>Sign in with Claude</strong>.</li>
          </ol>
          {canOpen && <button type="button" onClick={() => void open("install")} className={`${button} mt-3 border-vscode-accent bg-vscode-accent font-semibold text-white hover:brightness-110`}><Download size={13} /> Install Claude Code</button>}
        </div>
      </div>}

      {state === "error" && <div className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-500" />
        <div>
          <p className="text-xs font-semibold">Claude Code is installed, but Mosaic could not read its status</p>
          <p className="mt-0.5 break-words text-[11px] text-vscode-muted">{status?.error}</p>
          {canOpen && <button type="button" onClick={() => void open("sign-in")} className={`${button} mt-3 border-vscode-border hover:bg-vscode-hover`}><LogIn size={13} /> Sign in with Claude</button>}
        </div>
      </div>}
    </div>

    {usage && (state === "connected" || state === "api") && <div className="mt-3 space-y-2 border border-vscode-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[11px] font-semibold">Plan usage <span className="font-normal text-vscode-muted">· whole Claude account · as of {formatAsOf(usage.observedAt)}</span></p><ClaudeUsageRefreshButton /></div>
      <UsageBar label="5-hour limit" window={usage.fiveHour} />
      <UsageBar label="Weekly limit" window={usage.sevenDay} />
      <p className="text-[10px] text-vscode-muted">Updates after each Mosaic AI request. Refresh sends one tiny request (at most once a minute).</p>
    </div>}

    {showWaiting && <p className="mt-2 text-[11px] text-vscode-muted">{waiting === "install" ? "Installing in the other window… Come back here when it says Finished." : "Waiting for you to sign in in your browser… Come back here when you're done."}</p>}
    {error && <p role="alert" className="mt-2 text-[11px] text-red-400">{error}</p>}
    <p className="mt-3 text-[11px] text-vscode-muted">Your sign-in is handled by Claude Code and Anthropic. Mosaic never sees or stores your password.</p>
  </section>;
}
