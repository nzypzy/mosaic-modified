// AI tools for plain notes: Add to calendar, Polish and Insights. The note is always saved first;
// these only read it, and every result is shown for review before anything changes.
import { EVENT_TYPES, type CalendarEventType } from "@/features/calendar/lib/events";
import { parseRule } from "@/features/calendar/lib/recurrence";
import type { EventDraft } from "@/features/calendar/components/EventModal";

export type RunStructured = <T>(instruction: string, context?: string, options?: { model?: "sonnet" | "opus" | "haiku"; feature?: string }) => Promise<T>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

function weekdayName(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
}

// --- Add to calendar ---

export const EVENT_INSTRUCTION = (today: string) => `Turn the note into one calendar event. Today is ${today} (${weekdayName(today)}); resolve relative dates such as "tomorrow" or "next Monday" from today.
Return JSON with: title (short, specific), description (one or two sentences from the note), date (YYYY-MM-DD, the first occurrence), allDay (boolean), startTime and endTime ("HH:MM" 24-hour, or "" when all day or unknown), type (one of ${EVENT_TYPES.map((type) => type.value).join(", ")}), rrule (an iCalendar RRULE such as "FREQ=WEEKLY;BYDAY=MO,WE,FR", "FREQ=WEEKLY;INTERVAL=2;BYDAY=FR", "FREQ=MONTHLY;BYDAY=-1FR" or "FREQ=MONTHLY;BYMONTHDAY=15", with UNTIL=YYYYMMDD or COUNT=n when the note gives an end; "" when it does not repeat).
Use only what the note says. If the note gives no date, use today.`;

type EventSuggestion = Partial<{ title: string; description: string; date: string; allDay: boolean; startTime: string; endTime: string; type: string; rrule: string }>;

/** Checks Claude's event suggestion and turns it into a form draft (the user still confirms it). */
export function eventDraftFrom(suggestion: EventSuggestion, note: string, today: string, noteDate: string): EventDraft {
  const fallbackTitle = note.split(/\r?\n/).map((line) => line.trim()).find(Boolean)?.slice(0, 80) || "Note follow-up";
  const startTime = typeof suggestion.startTime === "string" && TIME.test(suggestion.startTime) ? suggestion.startTime : "";
  const endTime = startTime && typeof suggestion.endTime === "string" && TIME.test(suggestion.endTime) && suggestion.endTime > startTime ? suggestion.endTime : "";
  const type = EVENT_TYPES.some((option) => option.value === suggestion.type) ? suggestion.type as CalendarEventType : "other";
  const rrule = typeof suggestion.rrule === "string" && parseRule(suggestion.rrule) ? suggestion.rrule.replace(/^RRULE:/i, "") : "";
  return {
    title: String(suggestion.title || "").trim().slice(0, 120) || fallbackTitle,
    description: String(suggestion.description || "").trim().slice(0, 1000),
    date: typeof suggestion.date === "string" && DATE.test(suggestion.date) ? suggestion.date : today,
    allDay: !startTime || suggestion.allDay === true,
    startTime,
    endTime,
    type,
    rrule,
    source: { kind: "note", date: noteDate, excerpt: note.trim().slice(0, 300) },
  };
}

// --- Polish ---

export const POLISH_INSTRUCTION = `Polish the note: fix grammar, spelling, punctuation and structure (short paragraphs or bullet lists where helpful). Keep the meaning, every fact, name, number and date, and the same language mix (for example Taglish stays Taglish). Do not add information. Return JSON with: cleaned (the polished note as plain text) and changes (up to 5 short notes on what changed).`;

export type PolishResult = { cleaned: string; changes: string[] };

export function polishFrom(result: Partial<{ cleaned: unknown; changes: unknown }>): PolishResult {
  const cleaned = typeof result.cleaned === "string" ? result.cleaned.trim() : "";
  if (!cleaned) throw new Error("Claude returned an empty polished note.");
  const changes = Array.isArray(result.changes) ? result.changes.filter((item): item is string => typeof item === "string" && item.trim().length > 0).slice(0, 5) : [];
  return { cleaned, changes };
}

// --- Insights ---

export const INSIGHTS_INSTRUCTION = `Read the note and return JSON with: summary (2-3 sentences), keyPoints (up to 6 short strings), actionItems (up to 8 short, specific to-dos found in the note), checklist (up to 8 short steps, or [] when not useful), draftReply (a short, polite reply or email based on the note, or "" when the note is not something to reply to). Use only what the note says; do not invent facts.`;

export type NoteInsights = { summary: string; keyPoints: string[]; actionItems: string[]; checklist: string[]; draftReply: string };

export function insightsFrom(result: Partial<Record<keyof NoteInsights, unknown>>): NoteInsights {
  const list = (value: unknown, max: number) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim()).slice(0, max) : [];
  const insights = {
    summary: typeof result.summary === "string" ? result.summary.trim() : "",
    keyPoints: list(result.keyPoints, 6),
    actionItems: list(result.actionItems, 8),
    checklist: list(result.checklist, 8),
    draftReply: typeof result.draftReply === "string" ? result.draftReply.trim() : "",
  };
  if (!insights.summary && !insights.keyPoints.length && !insights.actionItems.length) throw new Error("Claude returned no insights for this note.");
  return insights;
}

export function insightsAsText(insights: NoteInsights) {
  const section = (title: string, items: string[]) => items.length ? `${title}\n${items.map((item) => `- ${item}`).join("\n")}` : "";
  return [
    insights.summary && `Summary\n${insights.summary}`,
    section("Key points", insights.keyPoints),
    section("Action items", insights.actionItems),
    section("Checklist", insights.checklist),
    insights.draftReply && `Draft reply\n${insights.draftReply}`,
  ].filter(Boolean).join("\n\n");
}
