// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBAProject } from "../lib/business-analysis";
import type { BAProject } from "../types/business-analysis";
import { ProjectBrief, ProjectUpdates, type ProjectRunStructured } from "./ProjectBrief";

afterEach(cleanup);

function Harness({ initial, runStructured, view }: { initial: BAProject; runStructured?: ProjectRunStructured; view: "brief" | "updates" }) {
  const [project, setProject] = useState(initial);
  const update = (updater: (current: BAProject) => BAProject) => setProject((current) => updater(current));
  return <>
    {view === "brief" ? <ProjectBrief project={project} updateProject={update} runStructured={runStructured} /> : <ProjectUpdates project={project} updateProject={update} runStructured={runStructured} />}
    <output data-testid="state">{JSON.stringify(project)}</output>
  </>;
}
const state = () => JSON.parse(screen.getByTestId("state").textContent || "{}") as BAProject;

describe("ProjectBrief", () => {
  it("edits the brief and the type's detail fields, and adds a custom detail", () => {
    render(<Harness initial={createBAProject("Laptops", "procurement")} view="brief" />);
    fireEvent.change(screen.getByLabelText("Objective"), { target: { value: "40 laptops for new hires" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "At risk" } });
    fireEvent.change(screen.getByLabelText("PO number value"), { target: { value: "PO-2026-118" } });
    fireEvent.click(screen.getByRole("button", { name: /Add detail/ }));
    const names = screen.getAllByLabelText("Detail name");
    fireEvent.change(names[names.length - 1], { target: { value: "Quotation ref" } });
    expect(state().brief).toMatchObject({ objective: "40 laptops for new hires", status: "At risk" });
    expect(state().details.find((detail) => detail.label === "PO number")?.value).toBe("PO-2026-118");
    expect(state().details.at(-1)?.label).toBe("Quotation ref");
  });

  it("sets up the project from pasted context after the user reviews it", async () => {
    const mock = vi.fn().mockResolvedValue({ brief: { objective: "Buy 40 laptops" }, details: [{ label: "Budget", value: "₱1.5M" }], tasks: [{ task: "Request quotations", priority: "High" }] });
    render(<Harness initial={createBAProject("Laptops", "procurement")} runStructured={mock as unknown as ProjectRunStructured} view="brief" />);
    fireEvent.click(screen.getByRole("button", { name: /Set up from context/ }));
    fireEvent.change(screen.getByLabelText("Project context"), { target: { value: "HR needs 40 laptops, budget 1.5M" } });
    fireEvent.click(screen.getByRole("button", { name: /Read context/ }));
    expect(await screen.findByText("Buy 40 laptops", { exact: false })).toBeTruthy();
    expect(mock.mock.calls[0][2]).toEqual({ model: "sonnet", feature: "IT Projects setup" });
    fireEvent.click(screen.getByRole("button", { name: "Apply 3 selected" }));
    await waitFor(() => expect(state().brief.objective).toBe("Buy 40 laptops"));
    expect(state().details.find((detail) => detail.label === "Budget")?.value).toBe("₱1.5M");
    expect(state().generalTasks[0].task).toBe("Request quotations");
  });
});

describe("ProjectUpdates", () => {
  it("adds a dated update and sets the project status from it", () => {
    render(<Harness initial={createBAProject("Laptops", "procurement")} view="updates" />);
    expect(screen.getByRole("button", { name: /Add update/ }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Update status"), { target: { value: "At risk" } });
    fireEvent.change(screen.getByLabelText("Done"), { target: { value: "2 of 3 quotations in" } });
    fireEvent.change(screen.getByLabelText("Blockers"), { target: { value: "Vendor C not replying" } });
    fireEvent.click(screen.getByRole("button", { name: /Add update/ }));
    expect(state().updates[0]).toMatchObject({ status: "At risk", done: "2 of 3 quotations in", blockers: "Vendor C not replying" });
    expect(state().brief.status).toBe("At risk");
    expect(screen.getByText("Vendor C not replying")).toBeTruthy();
  });

  it("drafts an update with Claude into the form; nothing is saved until Add update", async () => {
    const mock = vi.fn().mockResolvedValue({ status: "At risk", done: "- 2 quotations in", next: "- Chase Vendor C", blockers: "- Vendor C silent" });
    render(<Harness initial={createBAProject("Laptops", "procurement")} runStructured={mock as unknown as ProjectRunStructured} view="updates" />);
    fireEvent.click(screen.getByRole("button", { name: /Draft with Claude/ }));
    await waitFor(() => expect((screen.getByLabelText("Done") as HTMLTextAreaElement).value).toBe("- 2 quotations in"));
    expect(mock.mock.calls[0][2]).toEqual({ model: "sonnet", feature: "IT Projects status update" });
    expect((screen.getByLabelText("Update status") as HTMLSelectElement).value).toBe("At risk");
    expect(state().updates).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /Add update/ }));
    expect(state().updates[0]).toMatchObject({ status: "At risk", blockers: "- Vendor C silent" });
  });
});

describe("Add context label", () => {
  it("says Add context once the project has a brief", () => {
    const project = createBAProject("Laptops", "procurement");
    project.brief = { ...project.brief, objective: "40 laptops" };
    render(<Harness initial={project} runStructured={vi.fn() as unknown as ProjectRunStructured} view="brief" />);
    expect(screen.getByRole("button", { name: /Add context/ })).toBeTruthy();
  });
});
