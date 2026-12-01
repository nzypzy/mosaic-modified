import { describe, expect, it } from "vitest";
import { eventDraftFrom, insightsAsText, insightsFrom, polishFrom } from "./noteAi";

describe("note AI results", () => {
  it("turns a valid event suggestion into a form draft linked to the note", () => {
    const draft = eventDraftFrom({ title: "Server checks", date: "2026-12-07", startTime: "09:00", endTime: "09:30", type: "routine", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR" }, "Server checks every Mon, Wed, Fri at 9am", "2026-12-01", "2026-12-01");
    expect(draft).toMatchObject({ title: "Server checks", date: "2026-12-07", allDay: false, startTime: "09:00", endTime: "09:30", type: "routine", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR" });
    expect(draft.source).toEqual({ kind: "note", date: "2026-12-01", excerpt: "Server checks every Mon, Wed, Fri at 9am" });
  });

  it("falls back safely when the suggestion is empty or invalid", () => {
    const draft = eventDraftFrom({ date: "next week", startTime: "9am", type: "party", rrule: "EVERY MONDAY" }, "\n  Call the vendor about the laptops\nmore text", "2026-12-01", "2026-11-30");
    expect(draft).toMatchObject({ title: "Call the vendor about the laptops", date: "2026-12-01", allDay: true, startTime: "", type: "other", rrule: "" });
  });

  it("drops an end time before the start time", () => {
    expect(eventDraftFrom({ startTime: "10:00", endTime: "09:00" }, "x", "2026-12-01", "2026-12-01").endTime).toBe("");
  });

  it("checks polish and insights results", () => {
    expect(polishFrom({ cleaned: " Fixed. ", changes: ["spelling", 3, ""] })).toEqual({ cleaned: "Fixed.", changes: ["spelling"] });
    expect(() => polishFrom({ cleaned: "" })).toThrow(/empty/);
    const insights = insightsFrom({ summary: "Laptops are late.", keyPoints: ["Vendor delayed"], actionItems: ["Call vendor"], checklist: "no" as never, draftReply: "" });
    expect(insights.checklist).toEqual([]);
    expect(insightsAsText(insights)).toBe("Summary\nLaptops are late.\n\nKey points\n- Vendor delayed\n\nAction items\n- Call vendor");
    expect(() => insightsFrom({})).toThrow(/no insights/);
  });
});
