// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBAProject } from "../lib/business-analysis";
import type { BAProject } from "../types/business-analysis";
import type { ArchivedMeeting } from "@/features/meetings/types/meeting";
import type { ProjectRunStructured } from "./ProjectBrief";
import { ProjectAsk } from "./ProjectAsk";
import { ProjectRelated, meetingText } from "./ProjectRelated";

vi.mock("@/features/calendar/lib/events", async (original) => ({ ...(await original<typeof import("@/features/calendar/lib/events")>()), fetchEvents: vi.fn(async () => [
  { id: "e1", title: "Delivery deadline", description: "", type: "deadline", date: "2099-01-10", allDay: true, startTime: "", endTime: "", rrule: "", exdates: [], doneDates: [], projectId: "match" },
  { id: "e2", title: "Other project", description: "", type: "deadline", date: "2099-01-11", allDay: true, startTime: "", endTime: "", rrule: "", exdates: [], doneDates: [], projectId: "other" },
]) }));

afterEach(cleanup);

const meeting = (id: string, title: string): ArchivedMeeting => ({ id, meeting_id: id, title, date: "2026-12-05", meeting_type: "Internal", location: "", attendees_prime: [], attendees_external: [], summary: "Agreed on 3 quotes", items: [{ id: 1, topic: "Budget", discussion_point: "Cap at 1.5M", evidence: "", action_plan: "" }] as unknown as ArchivedMeeting["items"] });

function Harness({ initial, runStructured, meetings }: { initial: BAProject; runStructured?: ProjectRunStructured; meetings: ArchivedMeeting[] }) {
  const [project, setProject] = useState(initial);
  const [load] = useState(() => async () => meetings);
  return <>
    <ProjectRelated project={project} updateProject={(updater) => setProject((current) => updater(current))} loadMeetings={load} runStructured={runStructured} />
    <output data-testid="state">{JSON.stringify(project)}</output>
  </>;
}
const state = () => JSON.parse(screen.getByTestId("state").textContent || "{}") as BAProject;

describe("Related tab", () => {
  it("links a meeting, uses it as context, and lists only this project's events", async () => {
    const project = { ...createBAProject("Laptops", "procurement"), id: "match" };
    const run = vi.fn().mockResolvedValue({ raid: [{ type: "Decision", description: "Budget capped at ₱1.5M", impact: "High" }] });
    render(<Harness initial={project} meetings={[meeting("m1", "Kick-off"), meeting("m2", "Vendor call")]} runStructured={run as unknown as ProjectRunStructured} />);
    fireEvent.change(await screen.findByLabelText("Meeting to link"), { target: { value: "m2" } });
    fireEvent.click(screen.getByRole("button", { name: /Link/ }));
    expect(state().meetingIds).toEqual(["m2"]);
    expect(await screen.findByText("Delivery deadline")).toBeTruthy();
    expect(screen.queryByText("Other project")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Use Vendor call as context" }));
    expect((screen.getByLabelText("Project context") as HTMLTextAreaElement).value).toContain("Meeting: Vendor call");
    fireEvent.click(screen.getByRole("button", { name: /Read context/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Apply 1 selected" }));
    await waitFor(() => expect(state().raid[0]).toMatchObject({ id: "RAID-001", type: "Decision", description: "Budget capped at ₱1.5M", impact: "High", status: "Open" }));
  });

  it("edits notes and decisions", async () => {
    render(<Harness initial={createBAProject("Policy", "governance")} meetings={[]} />);
    fireEvent.change(screen.getByLabelText("Notes and decisions"), { target: { value: "Board approved scope" } });
    expect(state().discoveryNotes).toBe("Board approved scope");
    expect(meetingText(meeting("m1", "Kick-off"))).toContain("1. Budget\nCap at 1.5M");
  });
});

describe("Ask the project", () => {
  it("answers from the project's records only", async () => {
    const project = createBAProject("Laptops", "procurement");
    project.quotations = [{ id: "QUO-001", vendor: "Vendor A", amount: "₱1.1M", reference: "", date: "", delivery: "", warranty: "", chosen: "", notes: "" }];
    const run = vi.fn().mockResolvedValue({ answer: "Vendor A at ₱1.1M.", basedOn: ["Quotation details"] });
    render(<ProjectAsk project={project} runStructured={run as unknown as ProjectRunStructured} />);
    fireEvent.change(screen.getByLabelText("Question about the project"), { target: { value: "Which vendor is cheapest?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Vendor A at ₱1.1M.")).toBeTruthy();
    expect(screen.getByText("Based on: Quotation details")).toBeTruthy();
    expect(run.mock.calls[0][0]).toContain("Which vendor is cheapest?");
    expect(run.mock.calls[0][1]).toContain("Vendor A: ₱1.1M");
    expect(run.mock.calls[0][2]).toEqual({ model: "sonnet", feature: "Ask the project" });
  });
});
