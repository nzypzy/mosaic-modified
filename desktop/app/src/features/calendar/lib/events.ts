// Calendar events: local JSON records in "Mosaic Data/Calendar" (feature "events").
import { addDays, occurrences } from "./recurrence";

/** The kind of item decides its reminders (see the reminders feature). */
export type CalendarEventType = "meeting" | "deadline" | "routine" | "follow-up" | "holiday" | "other";

export const EVENT_TYPES: Array<{ value: CalendarEventType; label: string }> = [
  { value: "meeting", label: "Meeting / fixed time" },
  { value: "deadline", label: "Deadline / due task" },
  { value: "routine", label: "Routine" },
  { value: "follow-up", label: "Follow-up" },
  { value: "holiday", label: "Holiday" },
  { value: "other", label: "Other" },
];

export type CalendarEvent = {
  id: string;
  title: string;
  description: string;
  type: CalendarEventType;
  /** First (or only) day, YYYY-MM-DD. */
  date: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  /** iCalendar RRULE, empty when the event does not repeat. */
  rrule: string;
  /** Single occurrences removed from a repeating event. */
  exdates: string[];
  /** Occurrences marked done. */
  doneDates: string[];
  /** Where the event came from, e.g. a Notebook day note. */
  source?: { kind: "note"; date: string; excerpt: string };
  /** IT project this event belongs to (shown on the project's Related tab). */
  projectId?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type EventOccurrence = { event: CalendarEvent; date: string; done: boolean };

type StoredRecord = { id: string; title: string; data: Partial<CalendarEvent>; createdAt?: string; updatedAt?: string };

const TYPES = new Set(EVENT_TYPES.map((type) => type.value));
const TIME = /^\d{2}:\d{2}$/;

export function normalizeEvent(record: StoredRecord): CalendarEvent | null {
  const data = record.data || {};
  if (typeof data.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return null;
  const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  return {
    id: record.id,
    title: String(data.title || record.title || "Untitled event"),
    description: typeof data.description === "string" ? data.description : "",
    type: TYPES.has(data.type as CalendarEventType) ? data.type as CalendarEventType : "other",
    date: data.date,
    // No valid start time means all day.
    allDay: data.allDay === true || !(typeof data.startTime === "string" && TIME.test(data.startTime)),
    startTime: typeof data.startTime === "string" && TIME.test(data.startTime) ? data.startTime : "",
    endTime: typeof data.endTime === "string" && TIME.test(data.endTime) ? data.endTime : "",
    rrule: typeof data.rrule === "string" ? data.rrule : "",
    exdates: strings(data.exdates),
    doneDates: strings(data.doneDates),
    source: data.source && data.source.kind === "note" ? data.source : undefined,
    projectId: typeof data.projectId === "string" && data.projectId ? data.projectId.slice(0, 120) : undefined,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** All occurrences between two dates, grouped by day and sorted by time. */
export function occurrencesByDay(events: CalendarEvent[], from: string, to: string): Map<string, EventOccurrence[]> {
  const byDay = new Map<string, EventOccurrence[]>();
  for (const event of events) {
    for (const date of occurrences(event.date, event.rrule, from, to, event.exdates)) {
      const list = byDay.get(date) || [];
      list.push({ event, date, done: event.doneDates.includes(date) });
      byDay.set(date, list);
    }
  }
  for (const list of byDay.values()) list.sort((a, b) => (a.event.allDay ? "" : a.event.startTime).localeCompare(b.event.allDay ? "" : b.event.startTime) || a.event.title.localeCompare(b.event.title));
  return byDay;
}

/** The next occurrences from `today`, oldest first (for the Upcoming list). */
export function upcoming(events: CalendarEvent[], today: string, days = 14, limit = 6): EventOccurrence[] {
  const byDay = occurrencesByDay(events, today, addDays(today, days - 1));
  return [...byDay.keys()].sort().flatMap((date) => byDay.get(date) || []).slice(0, limit);
}

export function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function formatTimeRange(event: CalendarEvent) {
  if (event.allDay || !event.startTime) return "All day";
  const format = (value: string) => {
    const [h, m] = value.split(":").map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  return event.endTime ? `${format(event.startTime)} – ${format(event.endTime)}` : format(event.startTime);
}

// --- Local storage (desktop API) ---

export async function fetchEvents(): Promise<CalendarEvent[]> {
  const response = await fetch("/api/local/records?feature=events", { cache: "no-store" });
  if (!response.ok) throw new Error("Calendar events could not be loaded.");
  const body = await response.json() as { records?: StoredRecord[] };
  return (body.records || []).flatMap((record) => {
    const event = normalizeEvent(record);
    return event ? [event] : [];
  });
}

export async function saveEvent(event: Omit<CalendarEvent, "id" | "createdAt" | "updatedAt"> & { id?: string }): Promise<CalendarEvent> {
  const { id, ...data } = event;
  const response = await fetch("/api/local/records", {
    method: id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ feature: "events", ...(id ? { id } : {}), title: data.title, data }),
  });
  const body = await response.json().catch(() => ({})) as { record?: StoredRecord; error?: string };
  if (!response.ok || !body.record) throw new Error(body.error || "The event could not be saved.");
  const saved = normalizeEvent(body.record);
  if (!saved) throw new Error("The event could not be saved.");
  return saved;
}

export async function deleteEvent(id: string) {
  const response = await fetch(`/api/local/records?feature=events&id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw new Error("The event could not be deleted.");
}
