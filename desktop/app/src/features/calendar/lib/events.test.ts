import { describe, expect, it } from "vitest";
import { formatTimeRange, normalizeEvent, occurrencesByDay, upcoming, type CalendarEvent } from "./events";

const base: CalendarEvent = { id: "e1", title: "IT sync", description: "", type: "meeting", date: "2026-12-02", allDay: false, startTime: "09:00", endTime: "10:00", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR", exdates: ["2026-12-04"], doneDates: ["2026-12-02"] };

describe("calendar events", () => {
  it("normalizes stored records and drops broken ones", () => {
    expect(normalizeEvent({ id: "x", title: "T", data: { date: "2026-12-01" } })).toMatchObject({ title: "T", type: "other", allDay: true, rrule: "", exdates: [] });
    expect(normalizeEvent({ id: "x", title: "T", data: { date: "12/01/2026" } })).toBeNull();
    expect(normalizeEvent({ id: "x", title: "T", data: { date: "2026-12-01", startTime: "09:30", type: "nonsense" as never } })).toMatchObject({ allDay: false, startTime: "09:30", type: "other" });
  });

  it("groups occurrences by day, skipping removed ones and marking done ones", () => {
    const byDay = occurrencesByDay([base, { ...base, id: "e2", title: "All-day thing", allDay: true, startTime: "", rrule: "", date: "2026-12-07" }], "2026-12-01", "2026-12-07");
    expect([...byDay.keys()].sort()).toEqual(["2026-12-02", "2026-12-07"]);
    expect(byDay.get("2026-12-02")?.[0].done).toBe(true);
    expect(byDay.get("2026-12-07")?.map((item) => item.event.title)).toEqual(["All-day thing", "IT sync"]);
  });

  it("lists upcoming occurrences in date order", () => {
    expect(upcoming([base], "2026-12-05", 7).map((item) => item.date)).toEqual(["2026-12-07", "2026-12-09", "2026-12-11"]);
  });

  it("formats times", () => {
    expect(formatTimeRange(base)).toBe("9:00 AM – 10:00 AM");
    expect(formatTimeRange({ ...base, startTime: "13:05", endTime: "" })).toBe("1:05 PM");
    expect(formatTimeRange({ ...base, allDay: true })).toBe("All day");
  });
});
