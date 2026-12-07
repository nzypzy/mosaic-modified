"use client";

import { CheckSquare, Repeat, Square } from "lucide-react";
import { formatEchoDate } from "@/lib/dateUtils";
import { formatTimeRange, saveEvent, type CalendarEvent, type EventOccurrence } from "../lib/events";
import { describeRule } from "../lib/recurrence";

const TYPE_DOT: Record<CalendarEvent["type"], string> = {
  meeting: "bg-violet-500",
  deadline: "bg-red-500",
  routine: "bg-emerald-500",
  "follow-up": "bg-amber-500",
  holiday: "bg-pink-500",
  other: "bg-slate-400",
};

export function eventDotClass(type: CalendarEvent["type"]) {
  return TYPE_DOT[type];
}

/** A list of event occurrences: click to edit, tick to mark that occurrence done. */
export function CalendarEventList({ items, showDate = false, onOpen, onChanged, empty }: {
  items: EventOccurrence[];
  showDate?: boolean;
  onOpen: (event: CalendarEvent, date: string) => void;
  onChanged: () => void;
  empty: string;
}) {
  const toggleDone = async ({ event, date, done }: EventOccurrence) => {
    const doneDates = done ? event.doneDates.filter((value) => value !== date) : [...event.doneDates, date];
    try { await saveEvent({ ...event, doneDates }); onChanged(); } catch { /* the list reloads on the next change */ }
  };

  if (!items.length) return <p className="text-[11px] text-gray-400">{empty}</p>;
  return <ul className="space-y-1.5">
    {items.map((item) => <li key={`${item.event.id}-${item.date}`} className="flex items-start gap-2 border border-gray-200/90 bg-white/60 px-2.5 py-1.5 text-xs">
      <button type="button" aria-label={item.done ? "Mark not done" : "Mark done"} onClick={() => void toggleDone(item)} className="mt-0.5 shrink-0 text-gray-400 hover:text-gray-700">
        {item.done ? <CheckSquare size={13} /> : <Square size={13} />}
      </button>
      <button type="button" onClick={() => onOpen(item.event, item.date)} className="min-w-0 flex-1 text-left">
        <span className={`flex items-center gap-1.5 font-semibold text-[#1b1d1e] hover:text-[#003366] [overflow-wrap:anywhere] ${item.done ? "line-through opacity-60" : ""}`}>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TYPE_DOT[item.event.type]}`} />
          {item.event.title}
          {item.event.rrule && <Repeat size={11} className="shrink-0 text-gray-400" aria-label={describeRule(item.event.rrule, item.event.date)} />}
        </span>
        <span className="block text-[10px] text-gray-500">{showDate ? `${formatEchoDate(item.date)} · ` : ""}{formatTimeRange(item.event)}{item.event.rrule ? ` · ${describeRule(item.event.rrule, item.event.date)}` : ""}</span>
      </button>
    </li>)}
  </ul>;
}
