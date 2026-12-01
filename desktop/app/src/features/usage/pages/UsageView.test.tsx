// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ArchivedMeeting } from "@/features/meetings/types/meeting";
import { UsageView } from "./UsageView";

afterEach(() => { cleanup(); delete (window as { mosaicDesktop?: unknown }).mosaicDesktop; window.localStorage.clear(); });

const today = new Date();
const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

describe("UsageView", () => {
  it("shows meeting totals with actual ₱0 and the if-paid estimate, plus logged AI requests", async () => {
    let push: (entry: unknown) => void = () => {};
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = {
      getUsageLog: async () => [],
      onUsageLog: (listener: typeof push) => { push = listener; return () => {}; },
      getWorkspaceSettings: async () => ({ groqTranscriptionKeyCount: 5 }),
    };
    const meetings = [{ id: "a", title: "Vendor sync", date: iso, duration_minutes: 60, meeting_type: "External", location: "", summary: "", items: [] }] as unknown as ArchivedMeeting[];
    render(<UsageView meetings={meetings} />);
    const total = screen.getByText("Total meetings").closest("div")!.parentElement!;
    expect(within(total).getByText("1")).toBeTruthy();
    expect(screen.getByText("1h 0m", { selector: "p" })).toBeTruthy();
    // $0.1115 × 57 = ₱6.36 if paid; actual ₱0.00.
    expect(screen.getAllByText("₱6.36").length).toBeGreaterThan(0);
    expect(screen.getAllByText("₱0.00").length).toBeGreaterThan(0);
    expect(await screen.findByText("5")).toBeTruthy();
    act(() => push({ at: Date.now(), feature: "Meeting minutes", model: "claude-sonnet-5-5", inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.01, durationMs: 2000, ok: true }));
    expect(screen.getByText("Meeting minutes")).toBeTruthy();
    expect(screen.getByText("Sonnet 5.5")).toBeTruthy();
  });
});
