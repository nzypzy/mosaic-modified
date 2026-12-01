// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EventModal } from "./EventModal";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const saved = (data: Record<string, unknown>) => ({ ok: true, json: async () => ({ record: { id: "new-1", title: data.title, data } }) });

describe("EventModal", () => {
  it("saves a weekly Mon/Wed/Fri event as an RRULE", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => saved(JSON.parse(String(init.body)).data));
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    render(<EventModal draft={{ date: "2026-12-02" }} onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "Server checks" } });
    fireEvent.change(screen.getByLabelText("Repeats"), { target: { value: "WEEKLY" } });
    fireEvent.click(screen.getByRole("button", { name: "Monday" }));
    fireEvent.click(screen.getByRole("button", { name: "Friday" }));
    expect(screen.getByText("Every Mon, Wed, Fri")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.feature).toBe("events");
    expect(body.data).toMatchObject({ title: "Server checks", date: "2026-12-02", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR" });
  });

  it("offers the last Friday of the month and an end date", () => {
    vi.stubGlobal("fetch", vi.fn());
    render(<EventModal draft={{ date: "2026-12-25" }} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Repeats"), { target: { value: "MONTHLY" } });
    fireEvent.click(screen.getByLabelText(/On the last Fri/));
    fireEvent.click(screen.getByLabelText("Ends on a date"));
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2027-06-30" } });
    expect(screen.getByText("Monthly on the last Fri, until Jun 30, 2027")).toBeTruthy();
  });

  it("deletes only one occurrence of a repeating event", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => saved(JSON.parse(String(init.body)).data));
    vi.stubGlobal("fetch", fetchMock);
    const event = { id: "e1", title: "Sync", description: "", type: "meeting" as const, date: "2026-12-02", allDay: true, startTime: "", endTime: "", rrule: "FREQ=WEEKLY;BYDAY=WE", exdates: [], doneDates: [] };
    const onSaved = vi.fn();
    render(<EventModal event={event} occurrenceDate="2026-12-09" onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: /Delete/ }));
    fireEvent.click(screen.getByRole("button", { name: "Only 2026-12-09" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(fetchMock.mock.calls[0][1].method).toBe("PUT");
    expect(body.data.exdates).toEqual(["2026-12-09"]);
  });
});
