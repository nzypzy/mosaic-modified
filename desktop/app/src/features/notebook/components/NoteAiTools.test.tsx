// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NoteAiTools } from "./NoteAiTools";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("NoteAiTools", () => {
  it("opens the event form filled in by Claude, and saves it to the calendar", async () => {
    const runStructured = vi.fn().mockResolvedValue({ title: "Vendor call", date: "2026-12-03", startTime: "14:00", endTime: "14:30", type: "meeting", rrule: "" });
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => ({ ok: true, json: async () => ({ record: { id: "e1", title: "Vendor call", data: JSON.parse(String(init.body)).data } }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(<NoteAiTools noteDate="2026-12-01" readNote={() => "Call the vendor on Thursday 2pm"} runStructured={runStructured} onApply={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Add to calendar/ }));
    expect(await screen.findByDisplayValue("Vendor call")).toBeTruthy();
    expect(runStructured.mock.calls[0][1]).toBe("Call the vendor on Thursday 2pm");
    expect(runStructured.mock.calls[0][2]).toEqual({ model: "haiku", feature: "Note to calendar" });
    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    await waitFor(() => expect(screen.getByText("Added to the calendar.")).toBeTruthy());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body)).data).toMatchObject({ date: "2026-12-03", startTime: "14:00", source: { kind: "note", date: "2026-12-01" } });
  });

  it("still opens the form when Claude is unavailable", async () => {
    render(<NoteAiTools noteDate="2026-12-01" readNote={() => "Renew the domain"} runStructured={vi.fn().mockRejectedValue(new Error("offline"))} onApply={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Add to calendar/ }));
    expect(await screen.findByDisplayValue("Renew the domain")).toBeTruthy();
  });

  it("shows original vs polished and applies only after confirming", async () => {
    const onApply = vi.fn();
    render(<NoteAiTools noteDate="2026-12-01" readNote={() => "teh laptop is late"} runStructured={vi.fn().mockResolvedValue({ cleaned: "The laptop is late.", changes: ["Fixed spelling"] })} onApply={onApply} />);
    fireEvent.click(screen.getByRole("button", { name: /Polish/ }));
    expect(await screen.findByText("The laptop is late.")).toBeTruthy();
    expect(screen.getByText("teh laptop is late")).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /keep original below/ }));
    expect(onApply).toHaveBeenCalledWith("The laptop is late.", "replace-keep-original");
  });

  it("shows insights and can add them to the note", async () => {
    const onApply = vi.fn();
    render(<NoteAiTools noteDate="2026-12-01" readNote={() => "Vendor delayed laptops. Need to call."} runStructured={vi.fn().mockResolvedValue({ summary: "Laptops are delayed.", keyPoints: ["Vendor delay"], actionItems: ["Call vendor"], checklist: [], draftReply: "" })} onApply={onApply} />);
    fireEvent.click(screen.getByRole("button", { name: /Insights/ }));
    expect(await screen.findByText("Laptops are delayed.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to the note" }));
    expect(onApply.mock.calls[0][1]).toBe("append");
    expect(onApply.mock.calls[0][0]).toContain("Action items\n- Call vendor");
  });

  it("asks for a note first", async () => {
    const runStructured = vi.fn();
    render(<NoteAiTools noteDate="2026-12-01" readNote={() => "  "} runStructured={runStructured} onApply={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Insights/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Write a note first/);
    expect(runStructured).not.toHaveBeenCalled();
  });
});
