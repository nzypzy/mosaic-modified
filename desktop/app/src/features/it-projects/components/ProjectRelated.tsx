"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus, Link2, LoaderCircle, Sparkles, Unlink } from "lucide-react";
import type { BAProject } from "@/features/it-projects/types/business-analysis";
import type { ArchivedMeeting } from "@/features/meetings/types/meeting";
import { EventModal, type EventDraft } from "@/features/calendar/components/EventModal";
import { announceCalendarChange } from "@/features/calendar/hooks/useCalendarEvents";
import { fetchEvents, formatTimeRange, localToday, upcoming, type CalendarEvent } from "@/features/calendar/lib/events";
import { describeRule } from "@/features/calendar/lib/recurrence";
import { ProjectContextSetup, type ProjectRunStructured } from "./ProjectBrief";

type Update = (updater: (current: BAProject) => BAProject) => void;
const box = "border border-slate-200 bg-white p-4";
const small = "inline-flex min-h-8 items-center gap-1.5 border border-slate-300 px-2.5 text-xs font-semibold text-[#003366] hover:bg-slate-50 disabled:opacity-50";

/** Plain text of a meeting record, for "Use as context". */
export function meetingText(meeting: ArchivedMeeting) {
  const items = (meeting.items || []).map((item, index) => `${index + 1}. ${item.topic || "Discussion"}\n${item.discussion_point || item.evidence || ""}${item.action_plan ? `\nAction: ${item.action_plan}` : ""}`).join("\n\n");
  const actions = (meeting.action_items || []).map((item) => `- ${[item.action_plan, item.person_in_charge && `owner: ${item.person_in_charge}`, item.target_date && `due ${item.target_date}`].filter(Boolean).join("; ")}`).join("\n");
  return [`Meeting: ${meeting.title}`, `Date: ${meeting.date}`, meeting.summary && `Summary:\n${meeting.summary}`, meeting.meeting_notes && `Notes:\n${meeting.meeting_notes}`, items && `Discussion points:\n${items}`, actions && `Action items:\n${actions}`].filter(Boolean).join("\n\n");
}

/** Related tab: linked meetings, the project's calendar events, and notes & decisions. */
export function ProjectRelated({ project, updateProject, loadMeetings, runStructured }: {
  project: BAProject; updateProject: Update;
  loadMeetings?: () => Promise<ArchivedMeeting[]>;
  runStructured?: ProjectRunStructured;
}) {
  const [meetings, setMeetings] = useState<ArchivedMeeting[]>([]);
  const [meetingState, setMeetingState] = useState<"loading" | "ready" | "error">(loadMeetings ? "loading" : "ready");
  const [pick, setPick] = useState("");
  const [context, setContext] = useState<string | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [editing, setEditing] = useState<{ event?: CalendarEvent; draft?: EventDraft } | null>(null);

  useEffect(() => {
    if (!loadMeetings) return;
    let active = true;
    loadMeetings()
      .then((rows) => { if (active) { setMeetings(rows.filter((meeting) => meeting.status !== "scheduled")); setMeetingState("ready"); } })
      .catch(() => { if (active) setMeetingState("error"); });
    return () => { active = false; };
  }, [loadMeetings]);

  const refreshEvents = useCallback(() => fetchEvents().then((rows) => setEvents(rows.filter((event) => event.projectId === project.id))).catch(() => {}), [project.id]);
  useEffect(() => { void refreshEvents(); }, [refreshEvents]);

  const linked = useMemo(() => project.meetingIds.map((id) => meetings.find((meeting) => meeting.id === id)).filter((meeting): meeting is ArchivedMeeting => Boolean(meeting)), [project.meetingIds, meetings]);
  const unlinked = meetings.filter((meeting) => !project.meetingIds.includes(meeting.id)).sort((a, b) => b.date.localeCompare(a.date));
  const link = (id: string) => { if (id) updateProject((current) => ({ ...current, meetingIds: [...new Set([...current.meetingIds, id])] })); setPick(""); };
  const unlink = (id: string) => updateProject((current) => ({ ...current, meetingIds: current.meetingIds.filter((item) => item !== id) }));
  const today = localToday();
  const next = upcoming(events, today, 365, 50);

  return <section className="space-y-5" aria-label="Related">
    <header className="border-b border-slate-200 pb-3">
      <h2 className="font-serif text-xl font-bold italic text-[#003366]">Related</h2>
      <p className="mt-1 text-sm text-slate-600">Meetings, calendar items and notes that belong to this project.</p>
    </header>

    <div className={box}>
      <h3 className="text-sm font-semibold text-[#003366]">Meetings</h3>
      <p className="text-[11px] text-slate-500">Link Notetaker meetings about this project. Use one as context to update the brief, tasks and RAID log.</p>
      {meetingState === "loading" && <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><LoaderCircle size={13} className="animate-spin" /> Loading meetings…</p>}
      {meetingState === "error" && <p role="alert" className="mt-3 text-xs text-red-700">Meetings could not be loaded.</p>}
      {meetingState === "ready" && <>
        <div className="mt-3 flex flex-wrap gap-2">
          <select aria-label="Meeting to link" value={pick} onChange={(event) => setPick(event.target.value)} className="min-h-8 min-w-0 flex-1 border border-slate-300 bg-white px-2 text-xs">
            <option value="">{unlinked.length ? "Choose a meeting…" : "No other meetings"}</option>
            {unlinked.slice(0, 100).map((meeting) => <option key={meeting.id} value={meeting.id}>{meeting.date} · {meeting.title}</option>)}
          </select>
          <button type="button" disabled={!pick} onClick={() => link(pick)} className={small}><Link2 size={13} /> Link</button>
        </div>
        {linked.length === 0 ? <p className="mt-3 text-xs text-slate-500">No meetings linked yet.</p> : <ul className="mt-3 divide-y divide-slate-100">
          {linked.map((meeting) => <li key={meeting.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
            <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-slate-800">{meeting.title}</p><p className="text-[11px] text-slate-500">{meeting.date}{meeting.summary ? ` · ${meeting.summary.slice(0, 160)}${meeting.summary.length > 160 ? "…" : ""}` : ""}</p></div>
            <div className="flex gap-1">
              {runStructured && <button type="button" onClick={() => setContext(meetingText(meeting))} className={small} aria-label={`Use ${meeting.title} as context`}><Sparkles size={13} /> Use as context</button>}
              <button type="button" onClick={() => unlink(meeting.id)} className={small} aria-label={`Unlink ${meeting.title}`}><Unlink size={13} /></button>
            </div>
          </li>)}
        </ul>}
        {project.meetingIds.length > linked.length && <p className="mt-2 text-[11px] text-slate-500">{project.meetingIds.length - linked.length} linked meeting(s) are no longer in the archive.</p>}
      </>}
    </div>

    <div className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="text-sm font-semibold text-[#003366]">Calendar</h3><p className="text-[11px] text-slate-500">Deadlines, reviews and meetings for this project. They also show on the Dashboard calendar with reminders.</p></div>
        <button type="button" onClick={() => setEditing({ draft: { projectId: project.id, title: "", type: "deadline", date: today } })} className={small}><CalendarPlus size={13} /> Add event</button>
      </div>
      {events.length === 0 ? <p className="mt-3 text-xs text-slate-500">No calendar events for this project yet.</p> : <ul className="mt-3 divide-y divide-slate-100">
        {events.map((event) => {
          const nextDate = next.find((occurrence) => occurrence.event.id === event.id)?.date;
          return <li key={event.id}><button type="button" onClick={() => setEditing({ event })} className="flex w-full flex-wrap items-baseline justify-between gap-2 py-2 text-left hover:bg-slate-50">
            <span className="text-xs font-semibold text-slate-800">{event.title}</span>
            <span className="text-[11px] text-slate-500">{nextDate ? `next ${nextDate}` : `${event.date} (past)`} · {formatTimeRange(event)}{event.rrule ? ` · ${describeRule(event.rrule, event.date)}` : ""}</span>
          </button></li>;
        })}
      </ul>}
    </div>

    <div className={box}>
      <h3 className="text-sm font-semibold text-[#003366]">Notes and decisions</h3>
      <p className="text-[11px] text-slate-500">Free notes for this project. Notes sent from the Notebook appear here with their date. Reports include them.</p>
      <textarea aria-label="Notes and decisions" rows={8} value={project.discoveryNotes} onChange={(event) => updateProject((current) => ({ ...current, discoveryNotes: event.target.value }))} className="mt-2 w-full resize-y border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 focus:border-[#C9A33B] focus:outline-none" />
    </div>

    {context !== null && runStructured && <ProjectContextSetup title="Add context" initialContext={context} project={project} runStructured={runStructured} onClose={() => setContext(null)} onApply={(nextProject) => { updateProject(() => nextProject); setContext(null); }} />}
    {editing && <EventModal event={editing.event} draft={editing.draft} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); announceCalendarChange(); void refreshEvents(); }} onDeleted={() => { setEditing(null); announceCalendarChange(); void refreshEvents(); }} />}
  </section>;
}
