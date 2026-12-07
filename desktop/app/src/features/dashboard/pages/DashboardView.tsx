"use client";

import React, { useMemo, useState } from "react";
import { 
  Calendar as CalendarIcon, 
  Users, 
  ChevronLeft, 
  ChevronRight, 
  ArrowRight, 
  Plus,
  Lock,
  Clock
} from "lucide-react";
import { ArchivedMeeting } from "@/features/meetings/types/meeting";
import { meetingDurationMinutes } from "@/features/usage/lib/usageEstimates";
import { formatEchoDate } from "@/lib/dateUtils";
import { ClickUpDashboardPanel } from "@/features/clickup/components/ClickUpDashboardPanel";
import { useClickUpSnapshot } from "@/features/clickup/hooks/useClickUpSnapshot";
import { calendarMarks, type CalendarTaskMark } from "@/features/clickup/lib/clickupDesktop";
import { EventModal } from "@/features/calendar/components/EventModal";
import { CalendarEventList, eventDotClass } from "@/features/calendar/components/CalendarEventList";
import { CalendarAgenda, agendaTitle, type AgendaExtra, type AgendaMode } from "@/features/calendar/components/CalendarAgenda";
import { addDays } from "@/features/calendar/lib/recurrence";
import { useCalendarEvents } from "@/features/calendar/hooks/useCalendarEvents";
import { localToday, occurrencesByDay, upcoming, type CalendarEvent } from "@/features/calendar/lib/events";

interface DashboardViewProps {
  meetings: ArchivedMeeting[];
  onOpenMeeting: (meetingId: string) => void;
  onNewMinutes: () => void;
  onOpenClickUp?: () => void;
}

const MARK_LABEL: Record<CalendarTaskMark["kind"], string> = { due: "Due", start: "Starts", span: "In progress window" };

function DatePickerInput({
  value,
  onChange,
  placeholder = "YYYY-MM-DD",
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
}) {
  const dateInputRef = React.useRef<HTMLInputElement>(null);

  const handleIconClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (dateInputRef.current) {
      try {
        if (typeof dateInputRef.current.showPicker === "function") {
          dateInputRef.current.showPicker();
        } else {
          dateInputRef.current.focus();
        }
      } catch {
        dateInputRef.current.focus();
      }
    }
  };

  return (
    <div className="relative flex items-center">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full text-xs bg-[#FFFCFB] border border-gray-200 rounded-none px-2 py-1 pr-7 focus:outline-none focus:border-[#C9AB4C]"
      />
      <input
        type="date"
        ref={dateInputRef}
        onChange={(e) => {
          if (e.target.value) {
            onChange(e.target.value);
          }
        }}
        tabIndex={-1}
        className="absolute inset-0 opacity-0 pointer-events-none w-full h-full"
      />
      <button
        type="button"
        onClick={handleIconClick}
        title="Choose date from calendar"
        className="absolute right-1 text-gray-400 hover:text-[#003366] p-1 cursor-pointer"
      >
        <CalendarIcon size={13} />
      </button>
    </div>
  );
}

export function DashboardView({
  meetings,
  onOpenMeeting,
  onNewMinutes,
  onOpenClickUp,
}: DashboardViewProps) {
  // Date Filtering Mode: "all" | "specific" | "range"
  const [filterMode, setFilterMode] = useState<"all" | "specific" | "range">("all");
  const [specificDate, setSpecificDate] = useState<string>("2026-09-08");
  const [rangeStart, setRangeStart] = useState<string>("2026-09-01");
  const [rangeEnd, setRangeEnd] = useState<string>("2026-09-30");

  // Calendar month/year navigation state
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());

  // ClickUp tasks on the calendar: due dates, start dates and the days in between.
  const clickUp = useClickUpSnapshot();
  const taskMarks = useMemo(() => calendarMarks(clickUp?.tasks || []), [clickUp]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const selectedDayMarks = selectedDay ? taskMarks.get(selectedDay) || [] : [];

  // Own calendar events (Mosaic Data/Calendar), including repeating ones.
  const { events, reload: reloadEvents } = useCalendarEvents();
  const monthKey = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}`;
  const monthEvents = useMemo(() => occurrencesByDay(events, `${monthKey}-01`, `${monthKey}-31`), [events, monthKey]);
  const selectedDayEvents = useMemo(() => selectedDay ? occurrencesByDay(events, selectedDay, selectedDay).get(selectedDay) || [] : [], [events, selectedDay]);
  const upcomingEvents = useMemo(() => upcoming(events, localToday()), [events]);
  const [eventEditor, setEventEditor] = useState<{ event?: CalendarEvent; date?: string; newOn?: string } | null>(null);
  // Month grid, or a week / day agenda around `agendaAnchor`.
  const [calendarView, setCalendarView] = useState<"month" | AgendaMode>("month");
  const [agendaAnchor, setAgendaAnchor] = useState(() => localToday());
  const agendaExtras = (date: string): AgendaExtra[] => [
    ...meetings.filter((meeting) => meeting.date === date).map((meeting) => ({ key: `m-${meeting.id}`, label: meeting.title, detail: meeting.start_time || undefined, kind: "meeting" as const })),
    ...(taskMarks.get(date) || []).filter((mark) => mark.kind === "due").map(({ task }) => ({ key: `t-${task.id}`, label: task.name, detail: `Due · ${task.status}`, href: task.url, kind: "task" as const })),
  ];
  const moveAgenda = (step: number) => setAgendaAnchor((current) => addDays(current, step * (calendarView === "week" ? 7 : 1)));

  // Filter computation
  const filteredMeetings = meetings.filter((m) => {
    if (filterMode === "specific") {
      return m.date === specificDate;
    }
    if (filterMode === "range") {
      const matchStart = !rangeStart || m.date >= rangeStart;
      const matchEnd = !rangeEnd || m.date <= rangeEnd;
      return matchStart && matchEnd;
    }
    return true;
  });

  // Calendar logic
  const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(selectedYear, selectedMonth, 1).getDay(); // 0 = Sun

  // Map meeting dates to check if a day has meetings
  const meetingDatesSet = new Set(
    meetings.map((m) => {
      const parts = m.date.split("-");
      if (parts.length === 3) {
        return `${parseInt(parts[0])}-${parseInt(parts[1]) - 1}-${parseInt(parts[2])}`;
      }
      return m.date;
    })
  );

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header with Interactive Date / Date Range Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-gray-200/80">
        <div>
          <h1 className="text-2xl font-serif font-bold text-[#003366] italic">
            Executive Overview
          </h1>
          <p className="text-xs font-bold tracking-wider text-gray-400 uppercase mt-0.5">
            Meeting Intelligence & Operational Cadence
          </p>
        </div>

        {/* Minimalist Date Selection */}
        <div className="flex items-center gap-2">
          <div className="inline-flex bg-[#FFFCFB] p-0.5 rounded-none border border-gray-200 text-xs">
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`px-3 py-1 text-[11px] font-semibold tracking-wide transition-all ${
                filterMode === "all"
                  ? "bg-[#FFFCFB] text-[#1b1d1e] shadow-2xs border-b border-[#C9AB4C]"
                  : "text-gray-500 hover:text-gray-900"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("specific")}
              className={`px-3 py-1 text-[11px] font-semibold tracking-wide transition-all ${
                filterMode === "specific"
                  ? "bg-[#FFFCFB] text-[#1b1d1e] shadow-2xs border-b border-[#C9AB4C]"
                  : "text-gray-500 hover:text-gray-900"
              }`}
            >
              Date
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("range")}
              className={`px-3 py-1 text-[11px] font-semibold tracking-wide transition-all ${
                filterMode === "range"
                  ? "bg-[#FFFCFB] text-[#1b1d1e] shadow-2xs border-b border-[#C9AB4C]"
                  : "text-gray-500 hover:text-gray-900"
              }`}
            >
              Range
            </button>
          </div>

          {filterMode === "specific" && (
            <div className="w-32 animate-in fade-in duration-150">
              <DatePickerInput
                value={specificDate}
                onChange={(val) => setSpecificDate(val)}
                placeholder="YYYY-MM-DD"
              />
            </div>
          )}

          {filterMode === "range" && (
            <div className="flex items-center gap-1.5 animate-in fade-in duration-150">
              <div className="w-28">
                <DatePickerInput
                  value={rangeStart}
                  onChange={(val) => setRangeStart(val)}
                  placeholder="Start"
                />
              </div>
              <span className="text-gray-400 text-xs font-mono">→</span>
              <div className="w-28">
                <DatePickerInput
                  value={rangeEnd}
                  onChange={(val) => setRangeEnd(val)}
                  placeholder="End"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <ClickUpDashboardPanel snapshot={clickUp} onOpenClickUp={onOpenClickUp} />

      {/* Main Grid: Recent Meetings (Left) & Calendar (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column (7 cols): Recent Meetings List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-widest uppercase text-[#003366]">
              Recent Meetings {filterMode === "specific" ? `(Filtered: ${specificDate})` : filterMode === "range" ? `(Range: ${rangeStart} to ${rangeEnd})` : ""}
            </span>
            {filterMode !== "all" && (
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className="text-[11px] text-[#C9AB4C] hover:underline font-semibold"
              >
                Clear date filter
              </button>
            )}
          </div>

          <div className="space-y-3">
            {filteredMeetings.length > 0 ? (
              filteredMeetings.map((meeting) => (
                <div
                  key={meeting.id}
                  className="bg-[#FFFCFB] border border-gray-200/90 rounded-none p-5 shadow-2xs hover:border-[#C9AB4C]/80 transition-all group"
                >
                  <div className="flex items-start justify-between gap-4 mb-2.5">
                    <div>
                      <h3 className="font-serif font-bold text-lg text-[#003366] group-hover:text-[#1b1d1e] transition-colors">
                        {meeting.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        {meeting.is_confidential ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-none bg-amber-100 text-amber-900 border border-amber-300 uppercase tracking-wider flex items-center gap-1">
                            <Lock size={11} className="text-amber-800" /> Private
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-none bg-blue-50 text-[#003366] border border-blue-200 uppercase tracking-wider flex items-center gap-1">
                            <Users size={11} className="text-[#003366]" /> Shared
                          </span>
                        )}
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-none bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase tracking-wider">
                          {meeting.meeting_type}
                        </span>
                        <span className="text-xs text-gray-500 flex items-center gap-1 font-medium">
                          <CalendarIcon size={12} className="text-gray-400" /> {formatEchoDate(meeting.date)}
                        </span>
                        {/* Duration badge (time and cost totals are on the Usage page) */}
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-none bg-slate-100 text-[#003366] border border-slate-200 flex items-center gap-1" title="Meeting Duration">
                          <Clock size={10} className="text-[#C9AB4C]" /> {meetingDurationMinutes(meeting)}m
                        </span>
                        {meeting.location && (
                          <span className="text-xs text-gray-500">
                            • {meeting.location}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenMeeting(meeting.id)}
                      className="btn-outline !py-1.5 !px-3 !text-xs shrink-0 flex items-center gap-1.5 group-hover:bg-[#003366] group-hover:text-white group-hover:border-[#003366] transition-all rounded-none"
                    >
                      <span>Open Meeting Record</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>

                  {/* Executive Summary Paragraph */}
                  {meeting.summary && (
                    <p className="text-xs text-gray-600 leading-relaxed line-clamp-3 bg-[#FFFCFB]/70 p-3 rounded-none border border-gray-100 italic">
                      &ldquo;{meeting.summary}&rdquo;
                    </p>
                  )}

                  {/* Discussion count preview */}
                  <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-400">
                    <span>{meeting.items.length} Structured Discussion Point{meeting.items.length !== 1 ? "s" : ""}</span>
                    <span className="text-gray-400">
                      Attendees: {[...(meeting.attendees_prime || []), ...(meeting.attendees_external || [])].slice(0, 3).join(", ")}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="bg-[#FFFCFB] border border-gray-200 rounded-none p-8 text-center text-gray-400 text-xs">
                No meetings found for the selected filter.
              </div>
            )}
          </div>
        </div>

        {/* Right Column (5 cols): Interactive Calendar (Ask Echo is available from the top bar.) */}
        <div className="lg:col-span-5">
          <div className="bg-[#FFFCFB] border border-gray-200/90 rounded-none p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <span className="flex items-center gap-2">
                <span className="text-xs font-bold tracking-widest uppercase text-[#003366]">Calendar</span>
                <button type="button" onClick={() => setEventEditor({ newOn: selectedDay || localToday() })} className="inline-flex items-center gap-1 border border-gray-200 px-1.5 py-0.5 text-[10px] font-semibold text-[#003366] hover:bg-[#C9AB4C]/15">
                  <Plus size={11} /> Event
                </button>
              </span>
              <div className="flex items-center gap-1">
                <span role="group" aria-label="Calendar view" className="mr-2 inline-flex border border-gray-200">
                  {(["month", "week", "day"] as const).map((view) => <button key={view} type="button" aria-pressed={calendarView === view} onClick={() => { setCalendarView(view); if (view !== "month") setAgendaAnchor(selectedDay || localToday()); }} className={`px-1.5 py-0.5 text-[10px] font-semibold capitalize ${calendarView === view ? "bg-[#003366] text-white" : "text-[#003366] hover:bg-[#C9AB4C]/15"}`}>{view}</button>)}
                </span>
                {calendarView !== "month" ? <>
                  <span className="text-xs font-semibold text-gray-700 mr-2">{agendaTitle(agendaAnchor, calendarView)}</span>
                  <button type="button" aria-label={`Previous ${calendarView}`} onClick={() => moveAgenda(-1)} className="p-1 text-gray-500"><ChevronLeft size={15} /></button>
                  <button type="button" onClick={() => setAgendaAnchor(localToday())} className="px-1 text-[10px] font-semibold text-[#003366] hover:underline">Today</button>
                  <button type="button" aria-label={`Next ${calendarView}`} onClick={() => moveAgenda(1)} className="p-1 text-gray-500"><ChevronRight size={15} /></button>
                </> : <>
                <span className="text-xs font-semibold text-gray-700 mr-2">
                  {monthNames[selectedMonth]} {selectedYear}
                </span>
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => {
                    if (selectedMonth === 0) {
                      setSelectedMonth(11);
                      setSelectedYear(selectedYear - 1);
                    } else {
                      setSelectedMonth(selectedMonth - 1);
                    }
                  }}
                  className="p-1 hover:bg-[#FFFCFB] rounded-none text-gray-500 transition-colors"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => {
                    if (selectedMonth === 11) {
                      setSelectedMonth(0);
                      setSelectedYear(selectedYear + 1);
                    } else {
                      setSelectedMonth(selectedMonth + 1);
                    }
                  }}
                  className="p-1 hover:bg-[#FFFCFB] rounded-none text-gray-500 transition-colors"
                >
                  <ChevronRight size={15} />
                </button>
                </>}
              </div>
            </div>

            {calendarView !== "month" && <CalendarAgenda events={events} anchor={agendaAnchor} mode={calendarView} today={localToday()} extras={agendaExtras} onOpen={(event, date) => setEventEditor({ event, date })} onAdd={(date) => setEventEditor({ newOn: date })} onChanged={() => void reloadEvents()} />}

            {calendarView === "month" && <>
            {/* Days Header */}
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold tracking-wider text-gray-400 uppercase mb-2">
              <span>Su</span>
              <span>Mo</span>
              <span>Tu</span>
              <span>We</span>
              <span>Th</span>
              <span>Fr</span>
              <span>Sa</span>
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {/* Blank offset days */}
              {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                <div key={`blank-${i}`} className="h-9 flex items-center justify-center text-gray-300" />
              ))}

              {/* Days in Month */}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const formattedDate = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                const hasMeeting = meetingDatesSet.has(`${selectedYear}-${selectedMonth}-${dayNum}`) || 
                                   meetings.some((m) => m.date === formattedDate);
                const isSelected = filterMode === "specific" && specificDate === formattedDate;
                const isInRange = filterMode === "range" && rangeStart && rangeEnd && formattedDate >= rangeStart && formattedDate <= rangeEnd;
                const marks = taskMarks.get(formattedDate) || [];
                const hasTaskDue = marks.some((mark) => mark.kind === "due");
                const hasTaskWindow = marks.some((mark) => mark.kind !== "due");
                const isDaySelected = selectedDay === formattedDate;
                const dayEvents = monthEvents.get(formattedDate) || [];
                const hasEvent = dayEvents.length > 0;
                const holiday = dayEvents.find((item) => item.event.type === "holiday");

                return (
                  <button
                    key={`day-${dayNum}`}
                    type="button"
                    title={[hasEvent ? dayEvents.map((item) => item.event.title).join(", ") : "", marks.length ? `${marks.length} ClickUp task${marks.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") || undefined}
                    onClick={() => {
                      setSelectedDay((current) => current === formattedDate ? null : formattedDate);
                      if (hasMeeting) {
                        if (filterMode === "specific" && specificDate === formattedDate) {
                          setFilterMode("all");
                        } else {
                          setFilterMode("specific");
                          setSpecificDate(formattedDate);
                        }
                      }
                    }}
                    aria-label={holiday ? `${formattedDate}, holiday: ${holiday.event.title}` : undefined}
                    className={`h-9 rounded-none flex flex-col items-center justify-center relative transition-all ${isDaySelected && !isSelected ? "ring-1 ring-sky-500" : ""} ${holiday && !isSelected ? "bg-pink-500/15" : ""} ${
                      isSelected
                        ? "bg-[#003366] text-white font-bold shadow-xs"
                        : isInRange
                        ? "bg-[#C9AB4C]/25 text-[#003366] font-semibold border border-[#C9AB4C]/40"
                        : hasMeeting
                        ? `hover:bg-[#C9AB4C]/15 font-semibold text-[#003366] cursor-pointer ${hasTaskWindow ? "bg-sky-500/15" : ""}`
                        : hasTaskDue || hasTaskWindow || hasEvent
                        ? `font-semibold text-[#003366] hover:bg-sky-500/25 cursor-pointer ${hasTaskWindow ? "bg-sky-500/15" : ""}`
                        : "text-gray-600 hover:bg-[#FFFCFB]"
                    }`}
                  >
                    <span>{dayNum}</span>
                    {(hasMeeting || hasTaskDue || hasEvent) && (
                      <span className="absolute bottom-1 flex gap-0.5">
                        {hasMeeting && <span className="w-1.5 h-1.5 rounded-none bg-[#C9AB4C]" />}
                        {hasEvent && <span className={`w-1.5 h-1.5 rounded-full ${eventDotClass(dayEvents[0].event.type)}`} />}
                        {hasTaskDue && <span className="w-1.5 h-1.5 rounded-full bg-sky-600" />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-none bg-[#C9AB4C]"></span>Meetings</span>
                <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-violet-500"></span>Events</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-2 bg-pink-500/15 border border-pink-500/40"></span>Holiday</span>
                <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-sky-600"></span>ClickUp due date</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-2 bg-sky-500/15 border border-sky-500/30"></span>ClickUp timeline</span>
              </span>
              <span>Click a date for details</span>
            </div>

            {selectedDay && (
              <div className="mt-3 border-t border-gray-100 pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#003366]">{formatEchoDate(selectedDay)}</span>
                  <span className="flex items-center gap-3">
                    <button type="button" onClick={() => setEventEditor({ newOn: selectedDay })} className="text-[11px] text-[#003366] hover:underline">+ Add event</button>
                    <button type="button" onClick={() => setSelectedDay(null)} className="text-[11px] text-gray-400 hover:text-gray-700">Close</button>
                  </span>
                </div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-gray-400">Events</p>
                <CalendarEventList items={selectedDayEvents} onOpen={(event, date) => setEventEditor({ event, date })} onChanged={() => void reloadEvents()} empty="No events on this date." />
                <button type="button" onClick={() => { setAgendaAnchor(selectedDay); setCalendarView("day"); }} className="mt-1.5 text-[11px] text-[#003366] hover:underline">Open day view</button>
                <p className="mb-1.5 mt-3 text-[10px] font-bold uppercase tracking-widest text-gray-400">ClickUp</p>
                {selectedDayMarks.length ? (
                  <ul className="space-y-1.5">
                    {selectedDayMarks.map(({ task, kind }) => (
                      <li key={`${task.id}-${kind}`} className="flex items-start justify-between gap-2 border border-gray-200/90 bg-white/60 px-2.5 py-1.5 text-xs">
                        <a href={task.url} target="_blank" rel="noreferrer" className="min-w-0 font-semibold text-[#1b1d1e] hover:text-[#003366] hover:underline [overflow-wrap:anywhere]">{task.name}</a>
                        <span className="shrink-0 text-[10px] text-gray-500">{MARK_LABEL[kind]} · {task.status}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-gray-400">No ClickUp tasks on this date.</p>
                )}
              </div>
            )}
            </>}

            <div className="mt-3 border-t border-gray-100 pt-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[#003366]">Upcoming · next 14 days</p>
              <CalendarEventList items={upcomingEvents} showDate onOpen={(event, date) => setEventEditor({ event, date })} onChanged={() => void reloadEvents()} empty="Nothing scheduled. Use + Event to add one." />
            </div>
          </div>
        </div>

      </div>

      {eventEditor && <EventModal
        event={eventEditor.event}
        occurrenceDate={eventEditor.date}
        draft={eventEditor.newOn ? { date: eventEditor.newOn } : undefined}
        onClose={() => setEventEditor(null)}
        onSaved={() => { setEventEditor(null); void reloadEvents(); }}
        onDeleted={() => { setEventEditor(null); void reloadEvents(); }}
      />}
    </div>
  );
}
