"use client";

import { useEffect, useState } from "react";
import { Bell, Check, Sun, X } from "lucide-react";
import { formatEchoDate } from "@/lib/dateUtils";
import { fetchEvents, saveEvent } from "../lib/events";
import { announceCalendarChange } from "../hooks/useCalendarEvents";

export type ReminderItem = { key: string; eventId: string; date: string; label: string; title: string; type: string; time: string };
type DigestItem = { eventId: string; date: string; title: string; type: string; time: string };
export type ReminderPayload =
  | { kind: "reminders"; items: ReminderItem[] }
  | { kind: "digest"; date: string; today: DigestItem[]; overdue: DigestItem[]; clickUpOverdue?: number };

type Bridge = {
  onEventReminders?: (listener: (payload: ReminderPayload) => void) => () => void;
  snoozeEventReminder?: (reminder: ReminderItem, choice: string) => Promise<number>;
};

function bridge() {
  return (window as Window & { mosaicDesktop?: Bridge }).mosaicDesktop;
}

/** Marks one occurrence of an event done (the reminder rules then skip it). */
export async function markOccurrenceDone(eventId: string, date: string) {
  const event = (await fetchEvents()).find((item) => item.id === eventId);
  if (!event) throw new Error("This event no longer exists.");
  if (!event.doneDates.includes(date)) await saveEvent({ ...event, doneDates: [...event.doneDates, date] });
  announceCalendarChange();
}

const SNOOZE = [{ value: "60", label: "1 hour" }, { value: "tomorrow", label: "Tomorrow 9:00" }, { value: "next-week", label: "Next week" }];

/** Shows calendar reminders and the morning digest from the main process (bottom-right). */
export function EventReminderCenter({ onOpenDashboard }: { onOpenDashboard?: () => void }) {
  const [items, setItems] = useState<ReminderItem[]>([]);
  const [digest, setDigest] = useState<Extract<ReminderPayload, { kind: "digest" }> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => bridge()?.onEventReminders?.((payload) => {
    if (payload.kind === "digest") setDigest(payload);
    else setItems((current) => [...current.filter((item) => !payload.items.some((next) => next.key === item.key)), ...payload.items]);
  }), []);

  // Settings → Reminders → "Show today's digest".
  useEffect(() => {
    const show = (event: Event) => {
      const detail = (event as CustomEvent<ReminderPayload>).detail;
      if (detail?.kind === "digest") setDigest(detail);
    };
    window.addEventListener("mosaic-show-digest", show);
    return () => window.removeEventListener("mosaic-show-digest", show);
  }, []);

  const remove = (key: string) => setItems((current) => current.filter((item) => item.key !== key));

  const done = async (item: ReminderItem) => {
    setError("");
    try { await markOccurrenceDone(item.eventId, item.date); remove(item.key); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not mark it done."); }
  };

  const snooze = async (item: ReminderItem, choice: string) => {
    setError("");
    try { await bridge()?.snoozeEventReminder?.(item, choice); remove(item.key); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not snooze."); }
  };

  if (!items.length && !digest) return null;
  return <div className="fixed bottom-10 right-4 z-[9000] w-80 space-y-2" aria-live="polite">
    {digest && <section role="dialog" aria-label="Morning digest" className="border border-vscode-border bg-vscode-panel p-3 text-vscode-text shadow-xl">
      <div className="flex items-start justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold"><Sun size={14} className="text-amber-500" /> Your day · {formatEchoDate(digest.date)}</h2>
        <button type="button" aria-label="Close digest" onClick={() => setDigest(null)} className="text-vscode-muted hover:text-vscode-text"><X size={14} /></button>
      </div>
      <ul className="mt-2 space-y-1 text-[11px]">
        {digest.today.map((item) => <li key={`${item.eventId}-${item.date}`}>• {item.time ? `${item.time} ` : ""}{item.title}</li>)}
        {!digest.today.length && <li className="text-vscode-muted">No events today.</li>}
      </ul>
      {digest.overdue.length > 0 && <>
        <p className="mt-2 text-[10px] font-semibold uppercase text-red-400">Overdue deadlines</p>
        <ul className="mt-1 space-y-1 text-[11px]">{digest.overdue.map((item) => <li key={`${item.eventId}-${item.date}`} className="flex items-center justify-between gap-2">
          <span>• {item.title} <span className="text-vscode-muted">({formatEchoDate(item.date)})</span></span>
          <button type="button" onClick={() => void markOccurrenceDone(item.eventId, item.date).then(() => setDigest((current) => current && { ...current, overdue: current.overdue.filter((entry) => !(entry.eventId === item.eventId && entry.date === item.date)) }))} className="shrink-0 text-[10px] text-vscode-accent hover:underline">Done</button>
        </li>)}</ul>
      </>}
      {Boolean(digest.clickUpOverdue) && <p className="mt-2 text-[11px] text-vscode-muted">{digest.clickUpOverdue} overdue ClickUp task{digest.clickUpOverdue === 1 ? "" : "s"} assigned to you.</p>}
      {onOpenDashboard && <button type="button" onClick={() => { onOpenDashboard(); setDigest(null); }} className="mt-2 text-[11px] text-vscode-accent hover:underline">Open the dashboard</button>}
    </section>}

    {items.map((item) => <section key={item.key} role="alertdialog" aria-label={`Reminder: ${item.title}`} className="border border-vscode-accent/60 bg-vscode-panel p-3 text-vscode-text shadow-xl">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-vscode-accent"><Bell size={12} /> {item.label}</p>
          <p className="mt-0.5 text-xs font-semibold [overflow-wrap:anywhere]">{item.title}</p>
          <p className="text-[11px] text-vscode-muted">{formatEchoDate(item.date)}{item.time ? ` · ${item.time}` : ""}</p>
        </div>
        <button type="button" aria-label="Dismiss" onClick={() => remove(item.key)} className="text-vscode-muted hover:text-vscode-text"><X size={14} /></button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" onClick={() => void done(item)} className="inline-flex items-center gap-1 bg-vscode-accent px-2 py-1 text-[11px] font-semibold text-white hover:brightness-110"><Check size={12} /> Done</button>
        <select aria-label={`Snooze ${item.title}`} defaultValue="" onChange={(event) => { if (event.target.value) void snooze(item, event.target.value); }} className="border border-vscode-border bg-vscode-input px-1.5 py-1 text-[11px] text-vscode-text">
          <option value="" disabled>Snooze…</option>
          {SNOOZE.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>
    </section>)}
    {error && <p role="alert" className="border border-red-500/50 bg-vscode-panel px-2 py-1 text-[11px] text-red-400">{error}</p>}
  </div>;
}
