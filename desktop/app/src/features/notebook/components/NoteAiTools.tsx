"use client";

import { useRef, useState } from "react";
import { CalendarPlus, Copy, FolderInput, Lightbulb, LoaderCircle, Wand2, X } from "lucide-react";
import { SendToProject } from "./SendToProject";
import { EventModal, type EventDraft } from "@/features/calendar/components/EventModal";
import { announceCalendarChange } from "@/features/calendar/hooks/useCalendarEvents";
import { localToday } from "@/features/calendar/lib/events";
import {
  EVENT_INSTRUCTION, INSIGHTS_INSTRUCTION, POLISH_INSTRUCTION, eventDraftFrom, insightsAsText, insightsFrom, polishFrom,
  type NoteInsights, type PolishResult, type RunStructured,
} from "../lib/noteAi";

export type ApplyMode = "replace" | "replace-keep-original" | "append";

type Panel =
  | { kind: "loading"; label: string }
  | { kind: "error"; message: string }
  | { kind: "polish"; original: string; result: PolishResult; partial: boolean }
  | { kind: "insights"; result: NoteInsights }
  | null;

const tool = "inline-flex h-7 items-center gap-1 border border-vscode-border px-2 text-[11px] text-vscode-text hover:bg-vscode-hover disabled:opacity-50";

function copy(text: string) {
  void navigator.clipboard?.writeText(text).catch(() => {});
}

/**
 * Notebook → Notes: Add to calendar, Polish and Insights. Works on the selected text, or the whole note.
 * Nothing changes until the user confirms; the original note is never lost.
 */
export function NoteAiTools({ noteDate, readNote, runStructured, disabled, onApply }: {
  noteDate: string;
  readNote: () => string;
  runStructured: RunStructured;
  disabled?: boolean;
  onApply: (text: string, mode: ApplyMode) => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const selection = useRef("");

  // Remember a selection inside the note before the button takes focus.
  const rememberSelection = () => { selection.current = window.getSelection()?.toString().trim() || ""; };
  const source = () => selection.current || readNote().trim();
  const fail = (reason: unknown, fallback: string) => setPanel({ kind: "error", message: reason instanceof Error ? reason.message : fallback });

  const addToCalendar = async () => {
    const note = source();
    setNotice("");
    if (!note) { setPanel({ kind: "error", message: "Write a note first (or select part of it)." }); return; }
    const today = localToday();
    setPanel({ kind: "loading", label: "Claude is reading the note for a date and time…" });
    try {
      const suggestion = await runStructured<Parameters<typeof eventDraftFrom>[0]>(EVENT_INSTRUCTION(today), note, { model: "haiku", feature: "Note to calendar" });
      setDraft(eventDraftFrom(suggestion, note, today, noteDate));
      setPanel(null);
    } catch {
      // The AI is optional: open the form with what we have.
      setDraft(eventDraftFrom({}, note, today, noteDate));
      setPanel(null);
    }
  };

  const polish = async () => {
    const note = source();
    if (!note) { setPanel({ kind: "error", message: "Write a note first." }); return; }
    setPanel({ kind: "loading", label: "Claude is polishing the note…" });
    const partial = Boolean(selection.current);
    try { setPanel({ kind: "polish", original: note, partial, result: polishFrom(await runStructured(POLISH_INSTRUCTION, note, { model: "sonnet", feature: "Note polish" })) }); }
    catch (reason) { fail(reason, "The note could not be polished."); }
  };

  const insights = async () => {
    const note = source();
    if (!note) { setPanel({ kind: "error", message: "Write a note first." }); return; }
    setPanel({ kind: "loading", label: "Claude is reading the note…" });
    try { setPanel({ kind: "insights", result: insightsFrom(await runStructured(INSIGHTS_INSTRUCTION, note, { model: "sonnet", feature: "Note insights" })) }); }
    catch (reason) { fail(reason, "Insights could not be created."); }
  };

  const busy = disabled || panel?.kind === "loading";

  return <div className="mt-3">
    <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Note AI tools">
      <button type="button" className={tool} disabled={busy} onMouseDown={rememberSelection} onClick={() => void addToCalendar()} title="Create a calendar event from the note (or the selected text)"><CalendarPlus size={12} /> Add to calendar</button>
      <button type="button" className={tool} disabled={busy} onMouseDown={rememberSelection} onClick={() => void polish()} title="Fix grammar, spelling and structure"><Wand2 size={12} /> Polish</button>
      <button type="button" className={tool} disabled={busy} onMouseDown={rememberSelection} onClick={() => void insights()} title="Summary, key points, action items, checklist and a draft reply"><Lightbulb size={12} /> Insights</button>
      <button type="button" className={tool} disabled={busy} onMouseDown={rememberSelection} onClick={() => { const note = source(); setNotice(""); if (!note) { setPanel({ kind: "error", message: "Write a note first (or select part of it)." }); return; } setPanel(null); setSending(note); }} title="Send the note (or the selected text) to an IT project as an update, task or note"><FolderInput size={12} /> Send to project</button>
      {notice && <span role="status" className="text-[11px] text-green-500">{notice}</span>}
    </div>

    {panel && <section className="mt-2 border border-vscode-border bg-vscode-panel p-3 text-vscode-text" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-vscode-muted">
          {panel.kind === "polish" ? "Polished note" : panel.kind === "insights" ? "Insights" : panel.kind === "error" ? "Could not finish" : "Working"}
        </h3>
        {panel.kind !== "loading" && <button type="button" aria-label="Close" onClick={() => setPanel(null)} className="text-vscode-muted hover:text-vscode-text"><X size={14} /></button>}
      </div>

      {panel.kind === "loading" && <p className="mt-2 flex items-center gap-2 text-xs text-vscode-muted"><LoaderCircle size={13} className="animate-spin" /> {panel.label}</p>}
      {panel.kind === "error" && <p role="alert" className="mt-2 text-xs text-red-400">{panel.message}</p>}

      {panel.kind === "polish" && <>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <div><p className="mb-1 text-[10px] font-semibold uppercase text-vscode-muted">Original</p><pre className="max-h-64 overflow-auto whitespace-pre-wrap border border-vscode-border bg-vscode-editor p-2 font-sans text-xs">{panel.original}</pre></div>
          <div><p className="mb-1 text-[10px] font-semibold uppercase text-vscode-muted">Polished</p><pre className="max-h-64 overflow-auto whitespace-pre-wrap border border-vscode-accent/60 bg-vscode-editor p-2 font-sans text-xs">{panel.result.cleaned}</pre></div>
        </div>
        {panel.result.changes.length > 0 && <ul className="mt-2 list-disc pl-4 text-[11px] text-vscode-muted">{panel.result.changes.map((change) => <li key={change}>{change}</li>)}</ul>}
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" className={tool} onClick={() => copy(panel.result.cleaned)}><Copy size={12} /> Copy</button>
          {!panel.partial
            ? <>
              <button type="button" className={tool} onClick={() => { onApply(panel.result.cleaned, "replace-keep-original"); setPanel(null); setNotice("Polished. The original is kept below it."); }}>Use polished, keep original below</button>
              <button type="button" className="h-7 bg-vscode-accent px-2.5 text-[11px] font-semibold text-white hover:brightness-110" onClick={() => { onApply(panel.result.cleaned, "replace"); setPanel(null); setNotice("Polished."); }}>Replace note</button>
            </>
            : <button type="button" className="h-7 bg-vscode-accent px-2.5 text-[11px] font-semibold text-white hover:brightness-110" onClick={() => { onApply(panel.result.cleaned, "append"); setPanel(null); setNotice("Polished text added to the end of the note."); }}>Add to the note</button>}
        </div>
      </>}

      {panel.kind === "insights" && <div className="mt-2 space-y-3 text-xs">
        {panel.result.summary && <p className="leading-relaxed">{panel.result.summary}</p>}
        {panel.result.keyPoints.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase text-vscode-muted">Key points</p><ul className="list-disc space-y-0.5 pl-4">{panel.result.keyPoints.map((item) => <li key={item}>{item}</li>)}</ul></div>}
        {panel.result.actionItems.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase text-vscode-muted">Action items</p><ul className="space-y-1">{panel.result.actionItems.map((item) => <li key={item} className="flex items-start justify-between gap-2">
          <span>• {item}</span>
          <button type="button" className="shrink-0 text-[10px] text-vscode-accent hover:underline" onClick={() => setDraft({ ...eventDraftFrom({ title: item, type: "follow-up" }, item, localToday(), noteDate) })}>Add to calendar</button>
        </li>)}</ul></div>}
        {panel.result.checklist.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase text-vscode-muted">Checklist</p><ul className="space-y-0.5">{panel.result.checklist.map((item) => <li key={item}>☐ {item}</li>)}</ul></div>}
        {panel.result.draftReply && <div><p className="mb-1 text-[10px] font-semibold uppercase text-vscode-muted">Draft reply</p><pre className="whitespace-pre-wrap border border-vscode-border bg-vscode-editor p-2 font-sans">{panel.result.draftReply}</pre></div>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={tool} onClick={() => copy(insightsAsText(panel.result))}><Copy size={12} /> Copy all</button>
          <button type="button" className="h-7 bg-vscode-accent px-2.5 text-[11px] font-semibold text-white hover:brightness-110" onClick={() => { onApply(insightsAsText(panel.result), "append"); setPanel(null); setNotice("Insights added to the end of the note."); }}>Add to the note</button>
        </div>
      </div>}
    </section>}

    {sending !== null && <SendToProject text={sending} date={noteDate} onClose={() => setSending(null)} onSent={(name) => { setSending(null); setNotice(`Sent to ${name}.`); }} />}

    {draft && <EventModal draft={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); announceCalendarChange(); setNotice("Added to the calendar."); }} />}
  </div>;
}
