"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchEvents, type CalendarEvent } from "../lib/events";

const CHANGED = "mosaic-calendar-events-changed";

/** Tells every open calendar view to reload (after a save elsewhere, e.g. Notebook → Add to calendar). */
export function announceCalendarChange() {
  window.dispatchEvent(new Event(CHANGED));
}

/** Calendar events from Mosaic Data/Calendar. Empty outside the desktop app. */
export function useCalendarEvents() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setEvents(await fetchEvents());
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Calendar events could not be loaded.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchEvents().then((next) => { if (active) setEvents(next); }).catch(() => { /* not available outside the desktop app */ });
    const onChange = () => { void reload(); };
    window.addEventListener(CHANGED, onChange);
    return () => { active = false; window.removeEventListener(CHANGED, onChange); };
  }, [reload]);

  return { events, error, reload };
}
