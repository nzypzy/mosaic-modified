"use client";

import { useEffect, useState } from "react";
import { Bell, Sun } from "lucide-react";

export type ReminderSettingsValue = { enabled: boolean; quietEnabled: boolean; quietStart: string; quietEnd: string; digestEnabled: boolean; digestTime: string };

type Bridge = {
  getEventReminderSettings?: () => Promise<ReminderSettingsValue>;
  saveEventReminderSettings?: (value: Partial<ReminderSettingsValue>) => Promise<ReminderSettingsValue>;
  getEventDigest?: () => Promise<unknown>;
};

function bridge() {
  return (window as Window & { mosaicDesktop?: Bridge }).mosaicDesktop;
}

const RULES = [
  ["Meeting / fixed time", "1 day before at 9:00, and 15 minutes before"],
  ["Deadline / due task", "3 days before, 1 day before, the morning of, then in the morning digest until done"],
  ["Routine", "At its time each occurrence, plus a 5:00 PM nudge if not done"],
  ["Follow-up", "Once; snooze for 1 hour, until tomorrow or next week"],
  ["Other (repeating weekly/monthly)", "2 days before and the morning of"],
];

const time = "border border-vscode-border bg-vscode-input px-1.5 py-1 text-xs text-vscode-text disabled:opacity-50";

/** Settings → Reminders: calendar reminders, quiet hours and the morning digest (desktop notifications). */
export function ReminderSettings() {
  const [value, setValue] = useState<ReminderSettingsValue | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    bridge()?.getEventReminderSettings?.().then((next) => { if (active) setValue(next); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const update = async (patch: Partial<ReminderSettingsValue>) => {
    if (!value) return;
    setValue({ ...value, ...patch });
    setError("");
    try {
      const saved = await bridge()?.saveEventReminderSettings?.(patch);
      if (saved) setValue(saved);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The reminder settings could not be saved.");
    }
  };

  return <section className="border border-vscode-border bg-vscode-panel p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Bell size={15} /> Reminders</h2>
        <p className="mt-1 max-w-2xl text-xs text-vscode-muted">Desktop reminders for calendar events, based on each event&apos;s type. They work while Mosaic is open or in the tray. Mark done or snooze from the reminder.</p>
      </div>
      {value && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={value.enabled} onChange={(event) => void update({ enabled: event.target.checked })} /> On</label>}
    </div>

    {!value && <p className="mt-3 text-xs text-vscode-muted">Reminders are available in the Mosaic desktop app.</p>}
    {value && <>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="border border-vscode-border p-3">
          <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={value.quietEnabled} disabled={!value.enabled} onChange={(event) => void update({ quietEnabled: event.target.checked })} /> Quiet hours</label>
          <p className="mt-1 text-[11px] text-vscode-muted">No reminders in this time; they show when quiet hours end.</p>
          <div className="mt-2 flex items-center gap-2 text-[11px]">
            From <input type="time" aria-label="Quiet hours start" className={time} disabled={!value.enabled || !value.quietEnabled} value={value.quietStart} onChange={(event) => void update({ quietStart: event.target.value })} />
            to <input type="time" aria-label="Quiet hours end" className={time} disabled={!value.enabled || !value.quietEnabled} value={value.quietEnd} onChange={(event) => void update({ quietEnd: event.target.value })} />
          </div>
        </div>
        <div className="border border-vscode-border p-3">
          <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={value.digestEnabled} disabled={!value.enabled} onChange={(event) => void update({ digestEnabled: event.target.checked })} /> <Sun size={13} className="text-amber-500" /> Morning digest</label>
          <p className="mt-1 text-[11px] text-vscode-muted">Once a day: today&apos;s events, overdue deadlines and your overdue ClickUp tasks.</p>
          <div className="mt-2 flex items-center gap-2 text-[11px]">
            At <input type="time" aria-label="Morning digest time" className={time} disabled={!value.enabled || !value.digestEnabled} value={value.digestTime} onChange={(event) => void update({ digestTime: event.target.value })} />
            <button type="button" disabled={!value.enabled} onClick={() => void bridge()?.getEventDigest?.().then((digest) => window.dispatchEvent(new CustomEvent("mosaic-show-digest", { detail: digest })))} className="text-vscode-accent hover:underline disabled:opacity-50">Show today&apos;s digest</button>
          </div>
        </div>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-[11px] text-vscode-muted hover:text-vscode-text">When reminders are sent</summary>
        <table className="mt-2 w-full text-left text-[11px]">
          <tbody>{RULES.map(([type, rule]) => <tr key={type} className="border-t border-vscode-border"><td className="py-1 pr-3 font-semibold">{type}</td><td className="py-1 text-vscode-muted">{rule}</td></tr>)}</tbody>
        </table>
      </details>
    </>}
    {error && <p role="alert" className="mt-2 text-[11px] text-red-400">{error}</p>}
  </section>;
}
