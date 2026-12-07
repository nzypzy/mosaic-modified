// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "../lib/events";
import { CalendarAgenda, agendaDays, agendaTitle, weekStart } from "./CalendarAgenda";

afterEach(cleanup);

const event = (over: Partial<CalendarEvent>): CalendarEvent => ({ id: "e", title: "Event", description: "", type: "meeting", date: "2026-12-07", allDay: false, startTime: "09:00", endTime: "10:00", rrule: "", exdates: [], doneDates: [], ...over });

describe("calendar week and day views", () => {
  it("works out the week (Sunday to Saturday) and titles", () => {
    expect(weekStart("2026-12-09")).toBe("2026-12-06");
    expect(agendaDays("2026-12-09", "week")).toEqual(["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(agendaDays("2026-12-09", "day")).toEqual(["2026-12-09"]);
    expect(agendaTitle("2026-12-09", "week")).toBe("Dec 6 – Dec 12, 2026");
    expect(agendaTitle("2026-12-31", "week")).toBe("Dec 27 – Jan 2, 2027");
    expect(agendaTitle("2026-12-09", "day")).toBe("Wednesday, December 9, 2026");
  });

  it("lists each day's events in time order with repeats, meetings and ClickUp items", () => {
    const events = [
      event({ id: "late", title: "Vendor call", startTime: "15:00", endTime: "16:00" }),
      event({ id: "early", title: "Stand-up", startTime: "08:30", endTime: "08:45", rrule: "FREQ=DAILY" }),
    ];
    const onAdd = vi.fn();
    render(<CalendarAgenda events={events} anchor="2026-12-07" mode="week" today="2026-12-07" extras={(date) => date === "2026-12-08" ? [{ key: "t1", label: "Renew licence", kind: "task", detail: "Due" }] : []} onOpen={() => {}} onAdd={onAdd} onChanged={() => {}} />);
    const monday = screen.getByText("Mon 7 · Today").closest("li")!;
    expect([...monday.querySelectorAll("li")].map((item) => item.textContent?.includes("Stand-up") ? "Stand-up" : item.textContent?.includes("Vendor call") ? "Vendor call" : "")).toEqual(["Stand-up", "Vendor call"]);
    expect(screen.getAllByText("Stand-up")).toHaveLength(6); // starts Monday, so Mon–Sat
    expect(screen.getByText("Renew licence")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add event on 2026-12-09" }));
    expect(onAdd).toHaveBeenCalledWith("2026-12-09");
  });
});
