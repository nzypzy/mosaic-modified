import { afterEach, describe, expect, it, vi } from "vitest";
import { appendToNotes, createProposedAction, describeProposal, parseProposedActions, stripProposalMarkers } from "./proposedActions";

afterEach(() => vi.unstubAllGlobals());

const reply = `I prepared these for you. Press Create to add them.
MOSAIC_PROPOSED_ACTION: {"kind":"task","title":"Call the vendor","date":"2026-12-03","priority":"high","dueDate":"2026-12-05"}
MOSAIC_PROPOSED_ACTION: {"kind":"event","title":"Server checks","date":"2026-12-02","startTime":"09:00","endTime":"08:00","type":"routine","rrule":"FREQ=WEEKLY;BYDAY=MO,WE,FR"}
MOSAIC_PROPOSED_ACTION: {"kind":"meeting","title":"Budget review","date":"2026-12-04","startTime":"14:00","meetingType":"External","attendees":["Sam"," ",5]}
MOSAIC_PROPOSED_ACTION: {"kind":"note","date":"2026-12-01","text":"Laptops arrive Friday."}
MOSAIC_PROPOSED_ACTION: {"kind":"delete","id":"x","date":"2026-12-01"}
MOSAIC_PROPOSED_ACTION: {"kind":"task","title":"No date"}
MOSAIC_PROPOSED_ACTION: {not json}`;

describe("Echo proposals", () => {
  it("keeps only valid, supported proposals and cleans their fields", () => {
    const proposals = parseProposedActions(reply);
    expect(proposals.map((item) => item.kind)).toEqual(["task", "event", "meeting", "note"]);
    expect(proposals[0]).toMatchObject({ title: "Call the vendor", priority: "high", dueDate: "2026-12-05" });
    expect(proposals[1]).toMatchObject({ startTime: "09:00", endTime: "", allDay: false, rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR" });
    expect(proposals[2]).toMatchObject({ meetingType: "External", attendees: ["Sam"] });
  });

  it("caps proposals at 5 and hides the markers from the visible reply", () => {
    const many = Array.from({ length: 8 }, (_, i) => `MOSAIC_PROPOSED_ACTION: {"kind":"task","title":"T${i}","date":"2026-12-01"}`).join("\n");
    expect(parseProposedActions(many)).toHaveLength(5);
    expect(stripProposalMarkers(reply)).toBe("I prepared these for you. Press Create to add them.");
  });

  it("describes proposals for the confirmation card", () => {
    const [task] = parseProposedActions(reply);
    expect(describeProposal(task)).toMatchObject({ label: "Notebook task", title: "Call the vendor" });
    expect(describeProposal(task).detail).toContain("high priority");
  });

  it("appends to plain or rich notes without breaking them", () => {
    expect(appendToNotes("", "New")).toBe("New");
    expect(appendToNotes("Old", "New")).toBe("Old\n\nNew");
    expect(appendToNotes("mosaic-rich-notes:v1\n<p>Old</p>", "a <b>\nline")).toBe("mosaic-rich-notes:v1\n<p>Old</p><p>a &lt;b&gt;<br>line</p>");
  });

  it("creates a task through the Notebook API and returns what undo needs", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ task: { id: "t1" } }) }));
    vi.stubGlobal("fetch", fetchMock);
    const [task] = parseProposedActions(reply);
    expect(await createProposedAction(task)).toEqual({ kind: "task", id: "t1", title: "Call the vendor", date: "2026-12-03" });
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toMatchObject({ action: "create", date: "2026-12-03", name: "Call the vendor", priority: "high", dueDate: "2026-12-05" });
  });

  it("adds a note to the existing notes of that day", async () => {
    const fetchMock = vi.fn(async (url: string) => ({ ok: true, json: async () => url.includes("?date=") ? { notes: "Earlier note" } : { success: true } }));
    vi.stubGlobal("fetch", fetchMock);
    const note = parseProposedActions(reply)[3];
    const created = await createProposedAction(note);
    expect(created).toMatchObject({ kind: "note", previousNotes: "Earlier note", createdNotes: "Earlier note\n\nLaptops arrive Friday." });
  });

  it("reports API errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({ error: "Choose an existing Notebook list." }) })));
    await expect(createProposedAction(parseProposedActions(reply)[0])).rejects.toThrow("Choose an existing Notebook list.");
  });
});
