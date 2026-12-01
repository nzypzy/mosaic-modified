// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReminderSettings } from "./ReminderSettings";

afterEach(() => { cleanup(); delete (window as { mosaicDesktop?: unknown }).mosaicDesktop; });

describe("ReminderSettings", () => {
  it("loads and saves quiet hours and the digest time", async () => {
    const value = { enabled: true, quietEnabled: true, quietStart: "21:00", quietEnd: "07:00", digestEnabled: true, digestTime: "08:00" };
    const saveEventReminderSettings = vi.fn(async (patch) => ({ ...value, ...patch }));
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { getEventReminderSettings: vi.fn().mockResolvedValue(value), saveEventReminderSettings };
    render(<ReminderSettings />);
    const start = await screen.findByLabelText("Quiet hours start");
    fireEvent.change(start, { target: { value: "20:00" } });
    await waitFor(() => expect(saveEventReminderSettings).toHaveBeenCalledWith({ quietStart: "20:00" }));
    fireEvent.change(screen.getByLabelText("Morning digest time"), { target: { value: "07:30" } });
    await waitFor(() => expect(saveEventReminderSettings).toHaveBeenCalledWith({ digestTime: "07:30" }));
  });

  it("explains it is desktop-only in a browser", () => {
    render(<ReminderSettings />);
    expect(screen.getByText(/available in the Mosaic desktop app/)).toBeTruthy();
  });
});
