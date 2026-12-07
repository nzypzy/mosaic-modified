"use client";

import { addDays } from "../lib/recurrence";
import { occurrencesByDay, type CalendarEvent } from "../lib/events";
import { CalendarEventList } from "./CalendarEventList";

export type AgendaMode = "week" | "day";
export type AgendaExtra = { key: string; label: string; detail?: string; href?: string; kind: "meeting" | "task" };

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Sunday of the week that holds `date` (the month grid also starts on Sunday). */
export function weekStart(date: string) {
  return addDays(date, -new Date(`${date}T12:00:00Z`).getUTCDay());
}

/** The days an agenda shows: the whole week (Sun–Sat) or one day. */
export function agendaDays(anchor: string, mode: AgendaMode) {
  if (mode === "day") return [anchor];
  const start = weekStart(anchor);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function agendaTitle(anchor: string, mode: AgendaMode) {
  const format = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
  if (mode === "day") return format(anchor, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const days = agendaDays(anchor, "week");
  return `${format(days[0], { month: "short", day: "numeric" })} – ${format(days[6], { month: "short", day: "numeric", year: "numeric" })}`;
}

/** Week and day views: each day's events in time order, plus meetings and ClickUp items for that day. */
export function CalendarAgenda({ events, anchor, mode, today, extras, onOpen, onAdd, onChanged }: {
  events: CalendarEvent[];
  anchor: string;
  mode: AgendaMode;
  today: string;
  extras?: (date: string) => AgendaExtra[];
  onOpen: (event: CalendarEvent, date: string) => void;
  onAdd: (date: string) => void;
  onChanged: () => void;
}) {
  const days = agendaDays(anchor, mode);
  const byDay = occurrencesByDay(events, days[0], days[days.length - 1]);
  return <ol className="space-y-3" aria-label={mode === "week" ? "Week agenda" : "Day agenda"}>
    {days.map((date) => {
      const items = byDay.get(date) || [];
      const more = extras?.(date) || [];
      const weekday = WEEKDAY[new Date(`${date}T12:00:00Z`).getUTCDay()];
      return <li key={date} className={`border-l-2 pl-2.5 ${date === today ? "border-[#003366]" : "border-gray-200"}`}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#003366]">{mode === "week" ? `${weekday.slice(0, 3)} ${Number(date.slice(8))}` : weekday}{date === today ? " · Today" : ""}</span>
          <button type="button" onClick={() => onAdd(date)} className="text-[10px] text-[#003366] hover:underline" aria-label={`Add event on ${date}`}>+ Add</button>
        </div>
        {items.length === 0 && more.length === 0
          ? <p className="text-[11px] text-gray-400">{mode === "day" ? "Nothing scheduled." : "—"}</p>
          : <div className="space-y-1.5">
            {items.length > 0 && <CalendarEventList items={items} onOpen={onOpen} onChanged={onChanged} empty="" />}
            {more.length > 0 && <ul className="space-y-1">{more.map((item) => <li key={item.key} className="flex items-start justify-between gap-2 border border-dashed border-gray-200 px-2.5 py-1 text-[11px]">
              {item.href ? <a href={item.href} target="_blank" rel="noreferrer" className="min-w-0 font-semibold text-[#1b1d1e] hover:text-[#003366] hover:underline [overflow-wrap:anywhere]">{item.label}</a> : <span className="min-w-0 font-semibold text-[#1b1d1e] [overflow-wrap:anywhere]">{item.label}</span>}
              <span className="shrink-0 text-[10px] text-gray-500">{item.kind === "meeting" ? "Meeting" : "ClickUp"}{item.detail ? ` · ${item.detail}` : ""}</span>
            </li>)}</ul>}
          </div>}
      </li>;
    })}
  </ol>;
}
