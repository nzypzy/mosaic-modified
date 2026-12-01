// Ask Echo → create records safely. Claude never writes records: it proposes them with a marker line
//   MOSAIC_PROPOSED_ACTION: {"kind":"task", ...}
// Mosaic checks each proposal, shows it to the user, and only creates it after the user clicks Create.
import { EVENT_TYPES, saveEvent, type CalendarEventType } from "@/features/calendar/lib/events";
import { parseRule } from "@/features/calendar/lib/recurrence";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const MARKER = /^MOSAIC_PROPOSED_ACTION:\s*(\{.*\})\s*$/gm;
const MAX_PROPOSALS = 5;

export type ProposedAction =
  | { kind: "task"; title: string; date: string; dueDate: string; priority: "high" | "normal"; description: string }
  | { kind: "event"; title: string; date: string; allDay: boolean; startTime: string; endTime: string; type: CalendarEventType; rrule: string; description: string }
  | { kind: "meeting"; title: string; date: string; startTime: string; endTime: string; meetingType: "Internal" | "External" | "Team"; location: string; attendees: string[] }
  | { kind: "note"; date: string; text: string };

/** What Mosaic needs to undo a created record (same shape the desktop undo handler checks). */
export type CreatedRecord =
  | { kind: "task"; id: string; title: string; date: string }
  | { kind: "meeting" | "event"; id: string; title: string }
  | { kind: "note"; date: string; title: string; previousNotes: string; createdNotes: string };

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

function validate(raw: Record<string, unknown>): ProposedAction | null {
  const date = text(raw.date, 10);
  if (!DATE.test(date)) return null;
  switch (raw.kind) {
    case "task": {
      const title = text(raw.title, 200);
      if (!title) return null;
      const dueDate = text(raw.dueDate, 10);
      return { kind: "task", title, date, dueDate: DATE.test(dueDate) ? dueDate : "", priority: raw.priority === "high" ? "high" : "normal", description: text(raw.description, 2000) };
    }
    case "event": {
      const title = text(raw.title, 200);
      if (!title) return null;
      const startTime = TIME.test(text(raw.startTime, 5)) ? text(raw.startTime, 5) : "";
      const endTime = startTime && TIME.test(text(raw.endTime, 5)) && text(raw.endTime, 5) > startTime ? text(raw.endTime, 5) : "";
      const rrule = text(raw.rrule, 200).replace(/^RRULE:/i, "");
      return {
        kind: "event", title, date, allDay: !startTime || raw.allDay === true, startTime, endTime,
        type: EVENT_TYPES.some((option) => option.value === raw.type) ? raw.type as CalendarEventType : "other",
        rrule: rrule && parseRule(rrule) ? rrule : "",
        description: text(raw.description, 2000),
      };
    }
    case "meeting": {
      const title = text(raw.title, 200);
      if (!title) return null;
      const startTime = TIME.test(text(raw.startTime, 5)) ? text(raw.startTime, 5) : "09:00";
      const endTime = TIME.test(text(raw.endTime, 5)) && text(raw.endTime, 5) > startTime ? text(raw.endTime, 5) : "";
      const meetingType = raw.meetingType === "External" || raw.meetingType === "Team" ? raw.meetingType : "Internal";
      const attendees = Array.isArray(raw.attendees) ? raw.attendees.map((name) => text(name, 80)).filter(Boolean).slice(0, 30) : [];
      return { kind: "meeting", title, date, startTime, endTime, meetingType, location: text(raw.location, 120), attendees };
    }
    case "note": {
      const note = text(raw.text, 5000);
      return note ? { kind: "note", date, text: note } : null;
    }
    default:
      return null;
  }
}

/** Reads the proposals in a reply (max 5, invalid ones dropped). */
export function parseProposedActions(reply: string): ProposedAction[] {
  const proposals: ProposedAction[] = [];
  for (const match of reply.matchAll(MARKER)) {
    try {
      const raw = JSON.parse(match[1]) as Record<string, unknown>;
      const proposal = raw && typeof raw === "object" ? validate(raw) : null;
      if (proposal) proposals.push(proposal);
    } catch { /* ignore malformed markers */ }
    if (proposals.length >= MAX_PROPOSALS) break;
  }
  return proposals;
}

/** The reply without marker lines (what the user reads). */
export function stripProposalMarkers(reply: string) {
  return reply.replace(/^MOSAIC_PROPOSED_ACTION:.*$/gm, "").replace(/\n{3,}/g, "\n\n").trimEnd();
}

function formatDay(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

/** One-line summary for the confirmation card. */
export function describeProposal(action: ProposedAction): { label: string; title: string; detail: string } {
  switch (action.kind) {
    case "task":
      return { label: "Notebook task", title: action.title, detail: [`On ${formatDay(action.date)}`, action.dueDate ? `due ${formatDay(action.dueDate)}` : "", action.priority === "high" ? "high priority" : ""].filter(Boolean).join(" · ") };
    case "event":
      return { label: "Calendar event", title: action.title, detail: [formatDay(action.date), action.allDay ? "all day" : `${action.startTime}${action.endTime ? `–${action.endTime}` : ""}`, action.rrule ? "repeats" : ""].filter(Boolean).join(" · ") };
    case "meeting":
      return { label: "Scheduled meeting", title: action.title, detail: [formatDay(action.date), `${action.startTime}${action.endTime ? `–${action.endTime}` : ""}`, action.meetingType, action.location].filter(Boolean).join(" · ") };
    case "note":
      return { label: "Notebook note", title: `Add to the notes of ${formatDay(action.date)}`, detail: action.text.length > 140 ? `${action.text.slice(0, 140)}…` : action.text };
  }
}

// Notebook notes are plain text, or rich HTML behind this prefix (see MyDayView).
const RICH_NOTES_PREFIX = "mosaic-rich-notes:v1\n";
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function appendToNotes(previous: string, addition: string) {
  if (previous.startsWith(RICH_NOTES_PREFIX)) return `${previous}<p>${escapeHtml(addition).replace(/\n/g, "<br>")}</p>`;
  return previous.trim() ? `${previous}\n\n${addition}` : addition;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok || body.error) throw new Error(body.error || "Mosaic could not create this item.");
  return body;
}

/** Creates a confirmed proposal through Mosaic's own local API and returns what is needed to undo it. */
export async function createProposedAction(action: ProposedAction): Promise<CreatedRecord> {
  switch (action.kind) {
    case "task": {
      const body = await call<{ task?: { id?: string } }>("/api/my-day", { method: "POST", body: JSON.stringify({ action: "create", date: action.date, name: action.title, description: action.description, priority: action.priority === "high" ? "high" : null, dueDate: action.dueDate || null }) });
      if (!body.task?.id) throw new Error("The task could not be created.");
      return { kind: "task", id: body.task.id, title: action.title, date: action.date };
    }
    case "event": {
      const saved = await saveEvent({ title: action.title, description: action.description, type: action.type, date: action.date, allDay: action.allDay, startTime: action.startTime, endTime: action.endTime, rrule: action.rrule, exdates: [], doneDates: [] });
      return { kind: "event", id: saved.id, title: saved.title };
    }
    case "meeting": {
      const body = await call<{ meeting?: { id?: string } }>("/api/meetings", { method: "POST", body: JSON.stringify({ meeting: { title: action.title, date: action.date, start_time: action.startTime, end_time: action.endTime, meeting_type: action.meetingType, location: action.location, attendees_prime: [], attendees_external: action.attendees, notes: "", status: "scheduled", summary: "", items: [] } }) });
      if (!body.meeting?.id) throw new Error("The meeting could not be scheduled.");
      return { kind: "meeting", id: body.meeting.id, title: action.title };
    }
    case "note": {
      const current = await call<{ notes?: string }>(`/api/my-day?date=${encodeURIComponent(action.date)}`);
      const previousNotes = typeof current.notes === "string" ? current.notes : "";
      const createdNotes = appendToNotes(previousNotes, action.text);
      await call("/api/my-day", { method: "POST", body: JSON.stringify({ action: "note", date: action.date, notes: createdNotes }) });
      return { kind: "note", date: action.date, title: `Notes of ${action.date}`, previousNotes, createdNotes };
    }
  }
}
