// Usage page maths. Actual cost is what you pay today: Claude runs on the Claude plan (no per-request
// charge) and Groq transcription on free-tier keys. The "if paid" figures are estimates only: what the
// same work would cost on the pay-per-use Claude API and the paid Groq tier.
import type { ArchivedMeeting } from "@/features/meetings/types/meeting";

/** Claude API list prices, USD per million tokens (input / output), Dec 2026. */
export const CLAUDE_API_PRICES: Record<"sonnet" | "haiku" | "opus", { label: string; input: number; output: number }> = {
  sonnet: { label: "Claude Sonnet 5.5", input: 2, output: 10 },
  // On the Pro plan the "haiku" alias runs Claude Haiku 4.5.
  haiku: { label: "Claude Haiku 4.5", input: 1, output: 5 },
  opus: { label: "Claude Opus 5.5", input: 4, output: 20 },
};

/** Groq whisper-large-v3-turbo, USD per hour of audio (paid tier). */
export const GROQ_USD_PER_AUDIO_HOUR = 0.04;
export const DEFAULT_USD_TO_PHP = 57;

// Rough token sizes for one meeting (spoken English/Taglish ≈ 150 words/min ≈ 200 tokens/min).
const TRANSCRIPT_TOKENS_PER_MINUTE = 200;
const MINUTES_PROMPT_TOKENS = 4_000;
const MINUTES_OUTPUT_TOKENS = 2_500;
const DETAILS_PROMPT_TOKENS = 1_000;
const DETAILS_OUTPUT_TOKENS = 300;

/** Meeting length in minutes: saved duration, start/end time, transcript length, or 30 min. */
export function meetingDurationMinutes(m: ArchivedMeeting): number {
  if (typeof m.duration_minutes === "number" && m.duration_minutes > 0) return m.duration_minutes;
  if (typeof m.duration_seconds === "number" && m.duration_seconds > 0) return Math.max(1, Math.round(m.duration_seconds / 60));
  const { start_time: start, end_time: end } = m as ArchivedMeeting & { start_time?: string; end_time?: string };
  if (start && end) {
    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);
    const diff = (eh * 60 + em) - (sh * 60 + sm);
    if (Number.isFinite(diff) && diff > 0) return diff;
  }
  if (m.transcript && m.transcript.trim()) return Math.max(5, Math.round(m.transcript.trim().split(/\s+/).length / 130));
  return 30;
}

const tokenCost = (model: keyof typeof CLAUDE_API_PRICES, input: number, output: number) =>
  (input * CLAUDE_API_PRICES[model].input + output * CLAUDE_API_PRICES[model].output) / 1_000_000;

/** "If paid" estimate for one meeting: Groq transcription + Claude minutes (Sonnet) + meeting details (Haiku). */
export function meetingEstimateUsd(minutes: number) {
  const transcript = minutes * TRANSCRIPT_TOKENS_PER_MINUTE;
  const groq = (minutes / 60) * GROQ_USD_PER_AUDIO_HOUR;
  const claude = tokenCost("sonnet", transcript + MINUTES_PROMPT_TOKENS, MINUTES_OUTPUT_TOKENS) + tokenCost("haiku", transcript + DETAILS_PROMPT_TOKENS, DETAILS_OUTPUT_TOKENS);
  return { groq, claude, total: groq + claude };
}

export type MeetingUsageRow = { id: string; title: string; date: string; minutes: number; groqUsd: number; claudeUsd: number; totalUsd: number };

export type MeetingUsageSummary = {
  count: number;
  minutes: number;
  averageMinutes: number;
  groqUsd: number;
  claudeUsd: number;
  totalUsd: number;
  perHourUsd: number;
  rows: MeetingUsageRow[];
};

/** Recorded meetings only (scheduled ones have no audio or minutes yet). */
export function meetingUsage(meetings: ArchivedMeeting[]): MeetingUsageSummary {
  const rows = meetings
    .filter((meeting) => meeting.status !== "scheduled")
    .map((meeting) => {
      const minutes = meetingDurationMinutes(meeting);
      const estimate = meetingEstimateUsd(minutes);
      return { id: meeting.id, title: meeting.title || "Meeting", date: meeting.date || "", minutes, groqUsd: estimate.groq, claudeUsd: estimate.claude, totalUsd: estimate.total };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const sum = (key: "minutes" | "groqUsd" | "claudeUsd" | "totalUsd") => rows.reduce((total, row) => total + row[key], 0);
  const minutes = sum("minutes");
  const totalUsd = sum("totalUsd");
  return {
    count: rows.length,
    minutes,
    averageMinutes: rows.length ? Math.round(minutes / rows.length) : 0,
    groqUsd: sum("groqUsd"),
    claudeUsd: sum("claudeUsd"),
    totalUsd,
    perHourUsd: minutes ? totalUsd / (minutes / 60) : meetingEstimateUsd(60).total,
    rows,
  };
}

// --- Mosaic AI request log (from Claude Code) ---

export type UsageLogEntry = {
  at: number;
  feature: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Claude Code's estimate of the pay-per-use API price for this request. */
  costUsd: number;
  durationMs: number;
  ok: boolean;
};

export type Breakdown = { name: string; requests: number; tokens: number; costUsd: number };

const totalTokens = (entry: UsageLogEntry) => entry.inputTokens + entry.outputTokens + entry.cacheReadTokens + entry.cacheWriteTokens;

function breakdown(entries: UsageLogEntry[], key: (entry: UsageLogEntry) => string): Breakdown[] {
  const map = new Map<string, Breakdown>();
  for (const entry of entries) {
    const name = key(entry);
    const row = map.get(name) || { name, requests: 0, tokens: 0, costUsd: 0 };
    row.requests += 1;
    row.tokens += totalTokens(entry);
    row.costUsd += entry.costUsd;
    map.set(name, row);
  }
  return [...map.values()].sort((a, b) => b.costUsd - a.costUsd || b.requests - a.requests);
}

/** "claude-sonnet-5-5" → "Sonnet 5.5". */
export function modelName(model: string) {
  const match = /claude-(sonnet|haiku|opus|fable)-(\d+)(?:-(\d+))?/i.exec(model);
  if (!match) return model;
  return `${match[1][0].toUpperCase()}${match[1].slice(1)} ${match[2]}${match[3] ? `.${match[3]}` : ""}`;
}

function localDay(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function requestUsage(entries: UsageLogEntry[], days: string[]) {
  const byDay = new Map(days.map((day) => [day, { day, requests: 0, costUsd: 0 }]));
  for (const entry of entries) {
    const row = byDay.get(localDay(entry.at));
    if (row) { row.requests += 1; row.costUsd += entry.costUsd; }
  }
  return {
    requests: entries.length,
    failed: entries.filter((entry) => !entry.ok).length,
    tokens: entries.reduce((total, entry) => total + totalTokens(entry), 0),
    costUsd: entries.reduce((total, entry) => total + entry.costUsd, 0),
    byFeature: breakdown(entries, (entry) => entry.feature),
    byModel: breakdown(entries, (entry) => modelName(entry.model)),
    daily: [...byDay.values()],
  };
}

// --- Periods ---

export type Period = { kind: "all" } | { kind: "month" } | { kind: "30days" } | { kind: "range"; from: string; to: string };

export function periodBounds(period: Period, today: string): { from: string; to: string } | null {
  if (period.kind === "all") return null;
  if (period.kind === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  if (period.kind === "30days") {
    const d = new Date(`${today}T12:00:00`);
    d.setDate(d.getDate() - 29);
    return { from: localDay(d.getTime()), to: today };
  }
  return { from: period.from || "0000-01-01", to: period.to || "9999-12-31" };
}

export function inPeriod(date: string, bounds: { from: string; to: string } | null) {
  return !bounds || (date >= bounds.from && date <= bounds.to);
}

/** The days shown in the daily chart (the period, or the last 30 days for "all"), oldest first, max 62. */
export function chartDays(bounds: { from: string; to: string } | null, today: string) {
  const end = new Date(`${(bounds?.to && bounds.to < today ? bounds.to : today)}T12:00:00`);
  const start = new Date(`${bounds?.from || ""}T12:00:00`);
  const days: string[] = [];
  for (let i = 0; i < 62; i += 1) {
    const d = new Date(end);
    d.setDate(end.getDate() - i);
    const day = localDay(d.getTime());
    if (bounds && Number.isFinite(start.getTime()) && day < bounds.from) break;
    if (!bounds && i >= 30) break;
    days.unshift(day);
  }
  return days;
}

export function formatMoney(usd: number, rate: number, currency: "PHP" | "USD" = "PHP") {
  if (currency === "USD") return `$${usd < 0.01 && usd > 0 ? usd.toFixed(4) : usd.toFixed(2)}`;
  const php = usd * rate;
  return `₱${php.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours ? `${hours}h ${rest}m` : `${rest}m`;
}

export function formatTokens(tokens: number) {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}k`;
  return String(tokens);
}
