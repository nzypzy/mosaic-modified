// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventReminderCenter, type ReminderPayload } from "./EventReminderCenter";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete (window as { mosaicDesktop?: unknown }).mosaicDesktop; });

function setup() {
  let listener: (payload: ReminderPayload) => void = () => {};
  const snoozeEventReminder = vi.fn().mockResolvedValue(Date.now());
  (window as { mosaicDesktop?: unknown }).mosaicDesktop = { onEventReminders: (next: typeof listener) => { listener = next; return () => {}; }, snoozeEventReminder };
  render(<EventReminderCenter onOpenDashboard={vi.fn()} />);
  return { send: (payload: ReminderPayload) => act(() => listener(payload)), snoozeEventReminder };
}

const item = { key: "e1|2026-12-10|15-min", eventId: "e1", date: "2026-12-10", label: "In 15 minutes", title: "Vendor call", type: "meeting", time: "14:00" };

describe("EventReminderCenter", () => {
  it("shows a reminder and marks the occurrence done", async () => {
    const { send } = setup();
    const event = { id: "e1", title: "Vendor call", data: { title: "Vendor call", date: "2026-12-10", type: "meeting", doneDates: [] } };
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => init?.method === "PUT"
      ? { ok: true, json: async () => ({ record: { ...event, data: JSON.parse(String(init.body)).data } }) }
      : { ok: true, json: async () => ({ records: [event] }) });
    vi.stubGlobal("fetch", fetchMock);
    send({ kind: "reminders", items: [item] });
    expect(screen.getByText("Vendor call")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Done/ }));
    await waitFor(() => expect(screen.queryByText("Vendor call")).toBeNull());
    const put = fetchMock.mock.calls.find((call) => call[1]?.method === "PUT");
    expect(JSON.parse(String(put?.[1]?.body)).data.doneDates).toEqual(["2026-12-10"]);
  });

  it("snoozes until tomorrow", async () => {
    const { send, snoozeEventReminder } = setup();
    send({ kind: "reminders", items: [item] });
    fireEvent.change(screen.getByLabelText("Snooze Vendor call"), { target: { value: "tomorrow" } });
    await waitFor(() => expect(snoozeEventReminder).toHaveBeenCalledWith(item, "tomorrow"));
    await waitFor(() => expect(screen.queryByText("Vendor call")).toBeNull());
  });

  it("shows the morning digest", () => {
    const { send } = setup();
    send({ kind: "digest", date: "2026-12-10", today: [{ eventId: "a", date: "2026-12-10", title: "Standup", type: "routine", time: "09:00" }], overdue: [{ eventId: "b", date: "2026-12-08", title: "Report", type: "deadline", time: "" }], clickUpOverdue: 2 });
    expect(screen.getByText(/Standup/)).toBeTruthy();
    expect(screen.getByText(/Report/)).toBeTruthy();
    expect(screen.getByText("2 overdue ClickUp tasks assigned to you.")).toBeTruthy();
  });
});
