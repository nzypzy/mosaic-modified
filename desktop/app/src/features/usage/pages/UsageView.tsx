"use client";

import { useEffect, useState } from "react";
import { AudioLines, CalendarDays, Clock, Coins, Sparkles, Trash2 } from "lucide-react";
import type { ArchivedMeeting } from "@/features/meetings/types/meeting";
import { formatAsOf, formatReset, usageLevel, useClaudeUsage, windowPercent, type UsageWindow } from "@/lib/claudeUsage";
import { formatEchoDate } from "@/lib/dateUtils";
import { ClaudeUsageRefreshButton } from "@/components/ClaudeUsageRefreshButton";
import {
  CLAUDE_API_PRICES, DEFAULT_USD_TO_PHP, GROQ_USD_PER_AUDIO_HOUR, chartDays, formatMinutes, formatMoney, formatTokens, inPeriod, meetingUsage,
  periodBounds, requestUsage, type Period, type UsageLogEntry,
} from "../lib/usageEstimates";

type Bridge = {
  getUsageLog?: () => Promise<UsageLogEntry[]>;
  clearUsageLog?: () => Promise<boolean>;
  onUsageLog?: (listener: (entry: UsageLogEntry) => void) => () => void;
  getWorkspaceSettings?: () => Promise<{ groqTranscriptionKeyCount?: number }>;
};

function bridge() {
  return (window as Window & { mosaicDesktop?: Bridge }).mosaicDesktop;
}

const RATE_KEY = "mosaic.usage.usdToPhp";

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function localDay(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const card = "border border-vscode-border bg-vscode-panel p-4";
const BAR = { ok: "bg-emerald-500", warn: "bg-amber-500", high: "bg-red-500", reset: "bg-emerald-500" } as const;

function Stat({ label, value, hint, icon: Icon }: { label: string; value: string; hint?: string; icon: typeof Clock }) {
  return <div className={card}>
    <div className="flex items-start justify-between gap-2">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-vscode-muted">{label}</p>
      <Icon size={15} className="text-vscode-accent" />
    </div>
    <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
    {hint && <p className="mt-1 text-[11px] text-vscode-muted">{hint}</p>}
  </div>;
}

function LimitBar({ label, window }: { label: string; window: UsageWindow | null }) {
  if (!window) return null;
  const percent = windowPercent(window);
  return <div>
    <div className="flex justify-between text-xs"><span>{label}</span><span className="tabular-nums text-vscode-muted">{percent === null ? "reset since the last reading" : `${percent}% · resets ${formatReset(window.resetsAt)}`}</span></div>
    <div className="mt-1.5 h-2 w-full bg-vscode-border" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0}>
      <div className={`h-full ${BAR[usageLevel(window)]}`} style={{ width: `${percent ?? 0}%` }} />
    </div>
  </div>;
}

/** Usage: Claude plan limits, Mosaic's AI requests, and meeting time with actual vs "if paid" cost. */
export function UsageView({ meetings }: { meetings: ArchivedMeeting[] }) {
  const today = todayIso();
  const [period, setPeriod] = useState<Period>({ kind: "month" });
  const [rangeFrom, setRangeFrom] = useState(`${today.slice(0, 8)}01`);
  const [rangeTo, setRangeTo] = useState(today);
  const [log, setLog] = useState<UsageLogEntry[]>([]);
  const [groqKeys, setGroqKeys] = useState<number | null>(null);
  const [rate, setRate] = useState(() => {
    try { return Number(window.localStorage.getItem(RATE_KEY)) || DEFAULT_USD_TO_PHP; } catch { return DEFAULT_USD_TO_PHP; }
  });
  const [confirmClear, setConfirmClear] = useState(false);
  const limits = useClaudeUsage();

  useEffect(() => {
    let active = true;
    const desktop = bridge();
    desktop?.getUsageLog?.().then((entries) => { if (active) setLog(entries || []); }).catch(() => {});
    desktop?.getWorkspaceSettings?.().then((settings) => { if (active) setGroqKeys(settings?.groqTranscriptionKeyCount ?? null); }).catch(() => {});
    const unsubscribe = desktop?.onUsageLog?.((entry) => setLog((current) => [...current, entry]));
    return () => { active = false; unsubscribe?.(); };
  }, []);

  const saveRate = (value: number) => {
    const next = Number.isFinite(value) && value > 0 ? Math.min(value, 1000) : DEFAULT_USD_TO_PHP;
    setRate(next);
    try { window.localStorage.setItem(RATE_KEY, String(next)); } catch { /* this session only */ }
  };

  const effectivePeriod: Period = period.kind === "range" ? { kind: "range", from: rangeFrom, to: rangeTo } : period;
  const bounds = periodBounds(effectivePeriod, today);
  // Small, local data: computed on each render.
  const meetingStats = meetingUsage(meetings.filter((meeting) => inPeriod(meeting.date || "", bounds)));
  const days = chartDays(bounds, today);
  const requests = requestUsage(log.filter((entry) => inPeriod(localDay(entry.at), bounds)), days);
  const maxDaily = Math.max(1, ...requests.daily.map((day) => day.requests));
  const money = (usd: number) => formatMoney(usd, rate);

  const periods: Array<{ kind: Period["kind"]; label: string }> = [
    { kind: "month", label: "This month" }, { kind: "30days", label: "Last 30 days" }, { kind: "all", label: "All" }, { kind: "range", label: "Range" },
  ];

  return <section className="mx-auto w-full max-w-6xl space-y-6 px-6 py-8 text-vscode-text">
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-vscode-border pb-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-vscode-muted">Mosaic</p>
        <h1 className="mt-1 text-2xl font-semibold">Usage</h1>
        <p className="mt-1 max-w-2xl text-sm text-vscode-muted">Meetings, AI requests and plan limits. <strong className="text-vscode-text">Actual cost</strong> is what you pay now; <strong className="text-vscode-text">if paid</strong> is an estimate of the same work on pay-per-use pricing.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex border border-vscode-border text-[11px]" role="group" aria-label="Period">
          {periods.map((option) => <button key={option.kind} type="button" aria-pressed={period.kind === option.kind} onClick={() => setPeriod(option.kind === "range" ? { kind: "range", from: rangeFrom, to: rangeTo } : { kind: option.kind } as Period)}
            className={`px-2.5 py-1.5 ${period.kind === option.kind ? "bg-vscode-accent text-white" : "hover:bg-vscode-hover"}`}>{option.label}</button>)}
        </div>
        {period.kind === "range" && <span className="flex items-center gap-1 text-[11px]">
          <input type="date" aria-label="From" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} className="border border-vscode-border bg-vscode-input px-1.5 py-1" />
          to <input type="date" aria-label="To" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} className="border border-vscode-border bg-vscode-input px-1.5 py-1" />
        </span>}
      </div>
    </header>

    {/* Meetings (moved from the Dashboard) */}
    <div>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><CalendarDays size={15} /> Meetings</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total meetings" value={String(meetingStats.count)} hint="Recorded meetings (scheduled ones not counted)" icon={CalendarDays} />
        <Stat label="Total meeting time" value={formatMinutes(meetingStats.minutes)} hint={`Average ${formatMinutes(meetingStats.averageMinutes)} per meeting`} icon={Clock} />
        <Stat label="Actual cost" value={money(0)} hint="Claude: included in your Claude Pro plan · Groq: free tier" icon={Coins} />
        <Stat label="If paid (estimate)" value={money(meetingStats.totalUsd)} hint={`${money(meetingStats.perHourUsd)} per meeting hour · Claude ${money(meetingStats.claudeUsd)} + Groq ${money(meetingStats.groqUsd)}`} icon={Coins} />
      </div>
      {meetingStats.rows.length > 0 && <div className={`${card} mt-3 overflow-x-auto p-0`}>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-vscode-border text-[10px] uppercase tracking-wide text-vscode-muted">
            <tr><th className="px-3 py-2">Meeting</th><th className="px-3 py-2">Date</th><th className="px-3 py-2 text-right">Time</th><th className="px-3 py-2 text-right">Groq if paid</th><th className="px-3 py-2 text-right">Claude if paid</th><th className="px-3 py-2 text-right">Total if paid</th><th className="px-3 py-2 text-right">Actual</th></tr>
          </thead>
          <tbody>{meetingStats.rows.slice(0, 25).map((row) => <tr key={row.id} className="border-b border-vscode-border/60 last:border-0">
            <td className="max-w-[280px] truncate px-3 py-1.5" title={row.title}>{row.title}</td>
            <td className="px-3 py-1.5 text-vscode-muted">{row.date ? formatEchoDate(row.date) : "—"}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">{formatMinutes(row.minutes)}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">{money(row.groqUsd)}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">{money(row.claudeUsd)}</td>
            <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{money(row.totalUsd)}</td>
            <td className="px-3 py-1.5 text-right tabular-nums text-vscode-muted">{money(0)}</td>
          </tr>)}</tbody>
        </table>
        {meetingStats.rows.length > 25 && <p className="px-3 py-2 text-[11px] text-vscode-muted">Showing the 25 most recent of {meetingStats.rows.length} meetings; totals include all of them.</p>}
      </div>}
    </div>

    <div className="grid gap-4 lg:grid-cols-2">
      {/* Claude plan limits */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={15} /> Claude plan limits</h2><ClaudeUsageRefreshButton /></div>
        <p className="mt-1 text-[11px] text-vscode-muted">Whole Claude account (app, web and Claude Code), not only Mosaic.</p>
        {limits ? <div className="mt-3 space-y-3">
          <LimitBar label="5-hour limit" window={limits.fiveHour} />
          <LimitBar label="Weekly limit" window={limits.sevenDay} />
          <p className="text-[10px] text-vscode-muted">As of {formatAsOf(limits.observedAt)} · updates after each Mosaic AI request, or press Refresh.</p>
        </div> : <p className="mt-3 text-xs text-vscode-muted">Appears after Mosaic&apos;s first AI request, or press Refresh.</p>}
      </div>

      {/* Groq transcription */}
      <div className={card}>
        <h2 className="flex items-center gap-2 text-sm font-semibold"><AudioLines size={15} /> Groq transcription</h2>
        <dl className="mt-3 grid grid-cols-2 gap-y-2 text-xs">
          <dt className="text-vscode-muted">Audio transcribed</dt><dd className="text-right tabular-nums">{formatMinutes(meetingStats.minutes)}</dd>
          <dt className="text-vscode-muted">Actual cost</dt><dd className="text-right tabular-nums">{money(0)} <span className="text-vscode-muted">(free tier)</span></dd>
          <dt className="text-vscode-muted">If paid (estimate)</dt><dd className="text-right font-semibold tabular-nums">{money(meetingStats.groqUsd)}</dd>
          <dt className="text-vscode-muted">Keys in the pool</dt><dd className="text-right tabular-nums">{groqKeys ?? "—"}</dd>
        </dl>
        <p className="mt-3 text-[10px] text-vscode-muted">Paid price: whisper-large-v3-turbo, ${GROQ_USD_PER_AUDIO_HOUR.toFixed(2)} per audio hour. Based on meeting length.</p>
      </div>
    </div>

    {/* Mosaic AI requests (logged from Claude Code) */}
    <div className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={15} /> Mosaic AI requests</h2>
          <p className="mt-1 text-[11px] text-vscode-muted">Every Claude request Mosaic made in this period. Actual cost {money(0)} (Claude Pro). &quot;If paid&quot; is Claude Code&apos;s own API-price estimate, including its built-in instructions.</p>
        </div>
        <div className="text-right">
          <p className="text-xl font-semibold tabular-nums">{requests.requests} <span className="text-xs font-normal text-vscode-muted">requests</span></p>
          <p className="text-[11px] text-vscode-muted">{formatTokens(requests.tokens)} tokens · if paid {money(requests.costUsd)}{requests.failed ? ` · ${requests.failed} failed` : ""}</p>
        </div>
      </div>

      <div className="mt-4 flex h-24 items-end gap-0.5" role="img" aria-label="Requests per day">
        {requests.daily.map((day) => <div key={day.day} className="group relative flex-1" title={`${formatEchoDate(day.day)}: ${day.requests} requests · if paid ${money(day.costUsd)}`}>
          <div className={`w-full ${day.requests ? "bg-vscode-accent" : "bg-vscode-border"}`} style={{ height: `${day.requests ? Math.max(6, (day.requests / maxDaily) * 96) : 2}px` }} />
        </div>)}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-vscode-muted"><span>{days[0] ? formatEchoDate(days[0]) : ""}</span><span>{days.at(-1) ? formatEchoDate(days.at(-1) as string) : ""}</span></div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {[{ title: "By feature", rows: requests.byFeature }, { title: "By model", rows: requests.byModel }].map((table) => <div key={table.title}>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-vscode-muted">{table.title}</p>
          {table.rows.length ? <table className="w-full text-xs"><tbody>{table.rows.map((row) => <tr key={row.name} className="border-b border-vscode-border/60 last:border-0">
            <td className="py-1">{row.name}</td>
            <td className="py-1 text-right tabular-nums text-vscode-muted">{row.requests}×</td>
            <td className="py-1 text-right tabular-nums text-vscode-muted">{formatTokens(row.tokens)}</td>
            <td className="py-1 text-right tabular-nums">{money(row.costUsd)}</td>
          </tr>)}</tbody></table> : <p className="text-[11px] text-vscode-muted">No AI requests in this period yet.</p>}
        </div>)}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vscode-border pt-3 text-[11px]">
        <span className="text-vscode-muted">Kept on this PC for 180 days. Never uploaded.</span>
        {!confirmClear
          ? <button type="button" onClick={() => setConfirmClear(true)} className="inline-flex items-center gap-1 text-vscode-muted hover:text-red-400"><Trash2 size={12} /> Clear history</button>
          : <span className="flex items-center gap-2">Clear all request history?
            <button type="button" onClick={() => void bridge()?.clearUsageLog?.().then(() => { setLog([]); setConfirmClear(false); })} className="border border-red-500/60 bg-red-500/10 px-2 py-0.5 text-red-400">Clear</button>
            <button type="button" onClick={() => setConfirmClear(false)} className="text-vscode-muted">Cancel</button></span>}
      </div>
    </div>

    {/* How the estimates work */}
    <details className={card}>
      <summary className="cursor-pointer text-xs font-semibold">How the &quot;if paid&quot; estimates work</summary>
      <div className="mt-3 space-y-2 text-[11px] text-vscode-muted">
        <p><strong className="text-vscode-text">Actual cost is {money(0)}</strong>: Claude runs on your Claude Pro subscription (no per-request charge) and Groq on free-tier keys.</p>
        <p><strong className="text-vscode-text">Meetings, if paid:</strong> Groq transcription at ${GROQ_USD_PER_AUDIO_HOUR.toFixed(2)} per audio hour, plus Claude for the minutes ({CLAUDE_API_PRICES.sonnet.label}: ${CLAUDE_API_PRICES.sonnet.input} input / ${CLAUDE_API_PRICES.sonnet.output} output per million tokens) and the meeting details ({CLAUDE_API_PRICES.haiku.label}: ${CLAUDE_API_PRICES.haiku.input} / ${CLAUDE_API_PRICES.haiku.output}). A meeting minute is about 200 transcript tokens. Topic discovery and summary refinements are extra.</p>
        <p><strong className="text-vscode-text">AI requests, if paid:</strong> Claude Code&apos;s own estimate for each request. It includes Claude Code&apos;s built-in instructions, so it is higher than calling the API directly.</p>
        <label className="flex items-center gap-2 text-vscode-text">Exchange rate: $1 = ₱
          <input type="number" min={1} step="0.5" aria-label="Pesos per US dollar" value={rate} onChange={(e) => saveRate(Number(e.target.value))} className="w-20 border border-vscode-border bg-vscode-input px-1.5 py-0.5" />
        </label>
      </div>
    </details>
  </section>;
}
