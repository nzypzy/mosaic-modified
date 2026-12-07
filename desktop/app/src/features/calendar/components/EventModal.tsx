"use client";

import { useState, type FormEvent } from "react";
import { Repeat, Trash2, X } from "lucide-react";
import { EVENT_TYPES, deleteEvent, saveEvent, type CalendarEvent, type CalendarEventType } from "../lib/events";
import { PLAIN_REPEAT_EXAMPLES, firstDateNote, parsePlainRepeat } from "../lib/plainRepeat";
import { WEEKDAYS, buildRule, describeNth, describeRule, nthWeekdayOf, parseRule, type Frequency, type Weekday } from "../lib/recurrence";

type RepeatChoice = "none" | Frequency;
type MonthlyMode = "day" | "nth" | "last";
type EndMode = "never" | "until" | "count";

const DAY_LETTERS: Record<Weekday, string> = { SU: "S", MO: "M", TU: "T", WE: "W", TH: "T", FR: "F", SA: "S" };
const DAY_NAMES: Record<Weekday, string> = { SU: "Sunday", MO: "Monday", TU: "Tuesday", WE: "Wednesday", TH: "Thursday", FR: "Friday", SA: "Saturday" };
const UNIT: Record<Frequency, string> = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };

const field = "mt-1 w-full border border-vscode-border bg-vscode-input px-2.5 py-1.5 text-xs text-vscode-text outline-none focus:border-vscode-accent";
const label = "block text-[11px] font-semibold text-vscode-muted";

export type EventDraft = Partial<Omit<CalendarEvent, "id">>;

function weekdayOf(date: string): Weekday {
  return WEEKDAYS[new Date(`${date}T12:00:00`).getDay()];
}

/**
 * Create or edit a calendar event, with recurrence picked from plain options (saved as an RRULE).
 * `occurrenceDate` is set when the user opened one occurrence of a repeating event.
 */
export function EventModal({ event, draft, occurrenceDate, onClose, onSaved, onDeleted }: {
  event?: CalendarEvent;
  draft?: EventDraft;
  occurrenceDate?: string;
  onClose: () => void;
  onSaved: (event: CalendarEvent) => void;
  onDeleted?: (id: string) => void;
}) {
  const start = event || draft || {};
  const rule = parseRule(start.rrule);
  const [title, setTitle] = useState(start.title || "");
  const [type, setType] = useState<CalendarEventType>(start.type || "other");
  const [date, setDate] = useState(start.date || new Date().toISOString().slice(0, 10));
  const [allDay, setAllDay] = useState(start.allDay ?? !start.startTime);
  const [startTime, setStartTime] = useState(start.startTime || "09:00");
  const [endTime, setEndTime] = useState(start.endTime || "10:00");
  const [description, setDescription] = useState(start.description || "");
  const [repeat, setRepeat] = useState<RepeatChoice>(rule?.freq || "none");
  const [interval, setRepeatInterval] = useState(rule?.interval || 1);
  const [weekdays, setWeekdays] = useState<Weekday[]>(rule?.byDay?.length ? rule.byDay : [weekdayOf(start.date || date)]);
  const [monthlyMode, setMonthlyMode] = useState<MonthlyMode>(rule?.byNthDay ? "nth" : rule?.byMonthDay === -1 ? "last" : "day");
  const [endMode, setEndMode] = useState<EndMode>(rule?.until ? "until" : rule?.count ? "count" : "never");
  const [until, setUntil] = useState(rule?.until || "");
  const [count, setCount] = useState(rule?.count || 10);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [plain, setPlain] = useState("");
  const [plainNote, setPlainNote] = useState("");

  // "Type it in plain words": fills the repeat controls below (and moves the start to the first matching day).
  const applyPlain = () => {
    const parsed = parsePlainRepeat(plain, date);
    if (!parsed) { setPlainNote(`Not understood. Try e.g. "${PLAIN_REPEAT_EXAMPLES[0]}" or "${PLAIN_REPEAT_EXAMPLES[2]}".`); return; }
    const next = parsed.recurrence;
    setRepeat(next.freq);
    setRepeatInterval(next.interval);
    if (next.byDay?.length) setWeekdays(next.byDay);
    setMonthlyMode(next.byNthDay ? "nth" : next.byMonthDay === -1 ? "last" : "day");
    setEndMode(next.until ? "until" : next.count ? "count" : "never");
    if (next.until) setUntil(next.until);
    if (next.count) setCount(next.count);
    setPlainNote(firstDateNote(date, parsed.date));
    setDate(parsed.date);
  };

  const nth = nthWeekdayOf(date);
  const rrule = repeat === "none" ? "" : buildRule({
    freq: repeat,
    interval: Math.max(1, Math.min(99, interval || 1)),
    byDay: repeat === "WEEKLY" ? weekdays : undefined,
    byNthDay: repeat === "MONTHLY" && monthlyMode === "nth" ? nth : undefined,
    byMonthDay: repeat === "MONTHLY" && monthlyMode === "last" ? -1 : undefined,
    until: endMode === "until" ? until : undefined,
    count: endMode === "count" ? Math.max(1, Math.min(999, count || 1)) : undefined,
  });
  const recurring = Boolean(event?.rrule);
  const canSave = title.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && (repeat !== "WEEKLY" || weekdays.length > 0) && (endMode !== "until" || until >= date);

  const submit = async (formEvent: FormEvent) => {
    formEvent.preventDefault();
    if (!canSave) return;
    if (!allDay && endTime && endTime <= startTime) { setError("The end time must be after the start time."); return; }
    setSaving(true);
    setError("");
    try {
      const saved = await saveEvent({
        id: event?.id,
        title: title.trim(),
        description: description.trim(),
        type,
        date,
        allDay,
        startTime: allDay ? "" : startTime,
        endTime: allDay ? "" : endTime,
        rrule,
        exdates: event?.exdates || [],
        doneDates: event?.doneDates || [],
        source: event?.source || draft?.source,
        projectId: event?.projectId || draft?.projectId,
      });
      onSaved(saved);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The event could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (scope: "one" | "all") => {
    if (!event) return;
    setSaving(true);
    setError("");
    try {
      if (scope === "one" && occurrenceDate) {
        onSaved(await saveEvent({ ...event, exdates: [...new Set([...event.exdates, occurrenceDate])] }));
      } else {
        await deleteEvent(event.id);
        onDeleted?.(event.id);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The event could not be deleted.");
      setSaving(false);
    }
  };

  const toggleDay = (day: Weekday) => setWeekdays((current) => current.includes(day) ? current.filter((value) => value !== day) : WEEKDAYS.filter((value) => value === day || current.includes(value)));

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={event ? "Edit event" : "New event"}>
    <form onSubmit={submit} className="max-h-[90vh] w-full max-w-lg overflow-y-auto border border-vscode-border bg-vscode-panel text-vscode-text shadow-xl">
      <div className="flex items-center justify-between border-b border-vscode-border px-4 py-3">
        <h2 className="text-sm font-semibold">{event ? "Edit event" : "New event"}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="text-vscode-muted hover:text-vscode-text"><X size={16} /></button>
      </div>
      <div className="space-y-3 px-4 py-4">
        <label className={label}>Title *
          <input autoFocus className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Weekly IT sync" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>Type
            <select className={field} value={type} onChange={(e) => { const next = e.target.value as CalendarEventType; setType(next); if (next === "holiday") setAllDay(true); }} aria-label="Type">
              {EVENT_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className={label}>{repeat === "none" ? "Date" : "Starts on"} *
            <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 pb-1.5 text-[11px] text-vscode-muted">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
          </label>
          {!allDay && <>
            <label className={label}>Start<input type="time" className={field} value={startTime} onChange={(e) => setStartTime(e.target.value)} /></label>
            <label className={label}>End<input type="time" className={field} value={endTime} onChange={(e) => setEndTime(e.target.value)} /></label>
          </>}
        </div>

        <fieldset className="border border-vscode-border p-3">
          <legend className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-vscode-muted"><Repeat size={12} /> Repeat</legend>
          <div className="mb-3">
            <label className={label}>Type it in plain words
              <span className="flex gap-1.5">
                <input className={field} value={plain} onChange={(e) => setPlain(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyPlain(); } }} placeholder={`e.g. ${PLAIN_REPEAT_EXAMPLES.slice(0, 3).join(" · ")}`} aria-label="Repeat in plain words" />
                <button type="button" onClick={applyPlain} disabled={!plain.trim()} className="mt-1 shrink-0 border border-vscode-border px-2 text-[11px] hover:bg-vscode-hover disabled:opacity-50">Apply</button>
              </span>
            </label>
            {plainNote && <p className="mt-1 text-[11px] text-vscode-muted" role="status">{plainNote}</p>}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className={label}>Repeats
              <select className={field} value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatChoice)} aria-label="Repeats">
                <option value="none">Does not repeat</option>
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
              </select>
            </label>
            {repeat !== "none" && <label className={label}>Every
              <span className="flex items-center gap-1.5">
                <input type="number" min={1} max={99} className={`${field} w-16`} value={interval} onChange={(e) => setRepeatInterval(Number(e.target.value))} aria-label="Repeat every" />
                <span className="mt-1 text-[11px] text-vscode-muted">{UNIT[repeat]}{interval > 1 ? "s" : ""}</span>
              </span>
            </label>}
          </div>

          {repeat === "WEEKLY" && <div className="mt-3 flex gap-1" role="group" aria-label="Days of the week">
            {WEEKDAYS.map((day) => <button key={day} type="button" aria-label={DAY_NAMES[day]} aria-pressed={weekdays.includes(day)} onClick={() => toggleDay(day)}
              className={`h-7 w-7 border text-[11px] font-semibold ${weekdays.includes(day) ? "border-vscode-accent bg-vscode-accent text-white" : "border-vscode-border text-vscode-muted hover:bg-vscode-hover"}`}>{DAY_LETTERS[day]}</button>)}
          </div>}

          {repeat === "MONTHLY" && <div className="mt-3 space-y-1 text-[11px]">
            <label className="flex items-center gap-2"><input type="radio" name="monthly" checked={monthlyMode === "day"} onChange={() => setMonthlyMode("day")} /> On day {Number(date.slice(8, 10)) || 1}</label>
            <label className="flex items-center gap-2"><input type="radio" name="monthly" checked={monthlyMode === "nth"} onChange={() => setMonthlyMode("nth")} /> On {describeNth(nth)}</label>
            <label className="flex items-center gap-2"><input type="radio" name="monthly" checked={monthlyMode === "last"} onChange={() => setMonthlyMode("last")} /> On the last day of the month</label>
          </div>}

          {repeat !== "none" && <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px]">
            <span className="text-vscode-muted">Ends</span>
            <label className="flex items-center gap-1.5"><input type="radio" name="ends" aria-label="Ends never" checked={endMode === "never"} onChange={() => setEndMode("never")} /> Never</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="ends" aria-label="Ends on a date" checked={endMode === "until"} onChange={() => setEndMode("until")} /> On
              <input type="date" aria-label="End date" disabled={endMode !== "until"} className="border border-vscode-border bg-vscode-input px-1.5 py-0.5 text-[11px] disabled:opacity-50" value={until} min={date} onChange={(e) => setUntil(e.target.value)} /></label>
            <label className="flex items-center gap-1.5"><input type="radio" name="ends" aria-label="Ends after a number of times" checked={endMode === "count"} onChange={() => setEndMode("count")} /> After
              <input type="number" aria-label="Number of times" min={1} max={999} disabled={endMode !== "count"} className="w-14 border border-vscode-border bg-vscode-input px-1.5 py-0.5 text-[11px] disabled:opacity-50" value={count} onChange={(e) => setCount(Number(e.target.value))} /> times</label>
          </div>}

          <p className="mt-3 text-[11px] text-vscode-accent" aria-live="polite">{describeRule(rrule, date)}</p>
        </fieldset>

        <label className={label}>Notes
          <textarea rows={3} className={field} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        {(event?.source || draft?.source) && <p className="text-[11px] text-vscode-muted">From the Notebook note of {(event?.source || draft?.source)?.date}.</p>}
        {error && <p role="alert" className="text-[11px] text-red-400">{error}</p>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vscode-border px-4 py-3">
        <div>
          {event && !confirmDelete && <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 text-[11px] text-red-400 hover:text-red-300"><Trash2 size={13} /> Delete</button>}
          {event && confirmDelete && <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {recurring && occurrenceDate && <button type="button" disabled={saving} onClick={() => void remove("one")} className="border border-red-500/60 bg-red-500/10 px-2 py-1 text-red-400">Only {occurrenceDate}</button>}
            <button type="button" disabled={saving} onClick={() => void remove("all")} className="border border-red-500/60 bg-red-500/10 px-2 py-1 text-red-400">{recurring ? "All occurrences" : "Delete event"}</button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="px-2 py-1 text-vscode-muted">Cancel</button>
          </div>}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="border border-vscode-border px-3 py-1.5 text-xs hover:bg-vscode-hover">Cancel</button>
          <button type="submit" disabled={!canSave || saving} className="bg-vscode-accent px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50">{saving ? "Saving…" : "Save event"}</button>
        </div>
      </div>
    </form>
  </div>;
}
