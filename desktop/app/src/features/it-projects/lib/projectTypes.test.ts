import { describe, expect, it } from "vitest";
import { createBAProject, normalizeBAState, phaseKeyFor, templateLabel, withTypeDefaults } from "./business-analysis";
import { applyProposal, proposalFrom, proposalKeys } from "./projectAi";

describe("project types", () => {
  it("creates each type with its own phases and default detail fields", () => {
    const procurement = createBAProject("Laptop purchase", "procurement");
    expect(procurement.procurementPhases.map((phase) => phase.name)).toEqual(["Request & specs", "Quotations", "Evaluation", "Approval", "Purchase order", "Delivery & inspection", "Asset tagging & handover"]);
    expect(procurement.details.map((detail) => detail.label)).toContain("PO number");
    const governance = createBAProject("Acceptable use policy", "governance");
    expect(governance.governancePhases[0].name).toBe("Scoping");
    expect(governance.details.map((detail) => detail.label)).toContain("Framework / standard");
    expect(createBAProject("Misc").details).toEqual([]);
    expect(phaseKeyFor("procurement")).toBe("procurementPhases");
    expect(phaseKeyFor("dev")).toBe("phases");
    expect(templateLabel("governance")).toBe("IT Governance");
  });

  it("loads projects saved before this change without losing anything", () => {
    const old = { projects: [{ id: "p1", name: "Old", template: "general", description: "Replace laptops", generalTasks: [{ id: "TASK-001", task: "Get quotes" }] }, { id: "p2", name: "Older", requirements: [] }] };
    const [general, dev] = normalizeBAState(old).projects;
    expect(general.template).toBe("general");
    expect(general.brief.objective).toBe("Replace laptops");
    expect(general.brief.status).toBe("Not started");
    expect(general.generalTasks[0].task).toBe("Get quotes");
    expect(general.updates).toEqual([]);
    expect(dev.template).toBe("dev");
    expect(dev.procurementPhases).toHaveLength(7);
  });

  it("keeps brief, details and updates through save and load", () => {
    const base = createBAProject("Laptops", "procurement");
    const project = { ...base, brief: { ...base.brief, objective: "40 laptops", status: "At risk" as const } };
    project.updates = [{ id: "u1", date: "2026-12-01", status: "At risk", done: "2 quotes", next: "Vendor C", blockers: "", createdAt: "2026-12-01T00:00:00Z" }];
    const [loaded] = normalizeBAState(JSON.parse(JSON.stringify({ projects: [project] }))).projects;
    expect(loaded.template).toBe("procurement");
    expect(loaded.brief).toMatchObject({ objective: "40 laptops", status: "At risk" });
    expect(loaded.updates[0]).toMatchObject({ done: "2 quotes", next: "Vendor C" });
    expect(loaded.details.map((detail) => detail.label)).toEqual(project.details.map((detail) => detail.label));
  });

  it("switching type adds that type's detail fields and keeps existing ones", () => {
    const project = createBAProject("Thing", "general");
    project.details = [{ id: "d1", label: "PO number", value: "PO-77" }];
    const switched = withTypeDefaults(project, "procurement");
    expect(switched.template).toBe("procurement");
    expect(switched.details.filter((detail) => detail.label === "PO number")).toEqual([{ id: "d1", label: "PO number", value: "PO-77" }]);
    expect(switched.details.map((detail) => detail.label)).toContain("Delivery date");
  });
});

describe("Set up from context", () => {
  const project = createBAProject("Laptop & phone procurement", "procurement");
  const raw = {
    brief: { objective: "Buy 40 laptops and 40 phones for new hires", targetDate: "2027-01-31", priority: "High", status: "Exploding", startDate: "next week" },
    details: [{ label: "Items and quantity", value: "40 laptops, 40 phones" }, { label: "Budget", value: "₱1.5M" }, { label: "Requester", value: "HR" }, { label: "", value: "x" }],
    phases: [{ name: "Quotations", startDate: "2026-12-02", targetDate: "2026-12-10" }, { name: "Made-up phase", targetDate: "2026-12-20" }],
    tasks: [{ task: "Request 3 quotations", dueDate: "2026-12-05", priority: "High" }, { task: "" }],
    update: { done: "Request received", next: "Canvass vendors", blockers: "" },
  };

  it("keeps only valid suggestions", () => {
    const proposal = proposalFrom(raw, project);
    expect(proposal.brief.map((item) => item.field)).toEqual(["objective", "targetDate", "priority"]);
    expect(proposal.details).toHaveLength(3);
    expect(proposal.phases).toEqual([{ name: "Quotations", startDate: "2026-12-02", targetDate: "2026-12-10" }]);
    expect(proposal.tasks).toHaveLength(1);
    expect(proposal.update?.next).toBe("Canvass vendors");
  });

  it("applies only what the user ticked: fills existing details, adds new ones", () => {
    const proposal = proposalFrom(raw, project);
    const selected = new Set(proposalKeys(proposal).filter((key) => key !== "detail:2"));
    const next = applyProposal(project, proposal, selected, "2026-12-01");
    expect(next.brief.objective).toBe("Buy 40 laptops and 40 phones for new hires");
    expect(next.details.find((detail) => detail.label === "Items and quantity")?.value).toBe("40 laptops, 40 phones");
    expect(next.details.find((detail) => detail.label === "Budget")?.value).toBe("₱1.5M");
    expect(next.details.some((detail) => detail.label === "Requester")).toBe(false);
    expect(next.procurementPhases.find((phase) => phase.name === "Quotations")).toMatchObject({ startDate: "2026-12-02", targetDate: "2026-12-10" });
    expect(next.generalTasks[0]).toMatchObject({ id: "TASK-001", task: "Request 3 quotations", status: "To Do", priority: "High" });
    expect(next.updates[0]).toMatchObject({ date: "2026-12-01", next: "Canvass vendors" });
  });

  it("puts tasks of IT Development projects in the sprint backlog", () => {
    const dev = createBAProject("Portal", "dev");
    const proposal = proposalFrom({ tasks: [{ task: "Design login" }] }, dev);
    const next = applyProposal(dev, proposal, new Set(proposalKeys(proposal)), "2026-12-01");
    expect(next.sprintBacklog[0]).toMatchObject({ taskName: "Design login", status: "To Do" });
    expect(next.generalTasks).toEqual([]);
  });
});

describe("Add context for procurement and governance", () => {
  it("proposes new items and quotations for procurement, and tells Claude what is already there", async () => {
    const { contextInstruction } = await import("./projectAi");
    const project = createBAProject("Laptops", "procurement");
    project.quotations = [{ id: "QUO-001", vendor: "Vendor A", amount: "₱1.1M", reference: "", date: "", delivery: "", warranty: "", chosen: "", notes: "" }];
    expect(contextInstruction(project, "2026-12-07")).toContain("Quotations: Vendor A ₱1.1M");
    const proposal = proposalFrom({ items: [{ item: "Laptop", quantity: "40", unit: "pcs" }, { item: "" }], quotations: [{ vendor: "Vendor B", amount: "₱1.3M", date: "soon" }], findings: [{ finding: "ignored for procurement" }] }, project);
    expect(proposal.items).toHaveLength(1);
    expect(proposal.quotations[0]).toMatchObject({ vendor: "Vendor B", date: "" });
    expect(proposal.findings).toEqual([]);
    const next = applyProposal(project, proposal, new Set(proposalKeys(proposal)), "2026-12-07");
    expect(next.procurementItems[0]).toMatchObject({ id: "ITEM-001", item: "Laptop", quantity: "40" });
    expect(next.quotations.map((quote) => quote.id)).toEqual(["QUO-001", "QUO-002"]);
  });

  it("proposes findings for governance with a valid risk only", () => {
    const project = createBAProject("Access policy", "governance");
    const proposal = proposalFrom({ findings: [{ finding: "No MFA on VPN", risk: "Severe", owner: "Alex" }, { finding: "Shared admin accounts", risk: "High" }] }, project);
    expect(proposal.findings.map((item) => item.risk)).toEqual(["", "High"]);
    const next = applyProposal(project, proposal, new Set(["finding:1"]), "2026-12-07");
    expect(next.findings).toEqual([{ id: "FIND-001", finding: "Shared admin accounts", control: "", risk: "High", owner: "", dueDate: "", status: "Open", notes: "" }]);
  });
});

describe("Draft status update", () => {
  it("gives Claude the tasks, overdue items and latest update, and checks the answer", async () => {
    const { statusDraftContext, statusDraftFrom } = await import("./projectAi");
    const project = createBAProject("Laptops", "procurement");
    project.generalTasks = [{ id: "TASK-001", task: "Request quotations", owner: "", dueDate: "2026-12-01", status: "In Progress", priority: "", notes: "" }];
    project.updates = [{ id: "u1", date: "2026-11-30", status: "On track", done: "Request received", next: "Canvass", blockers: "", createdAt: "" }];
    const context = statusDraftContext(project, "2026-12-07");
    expect(context).toContain("Request quotations | In Progress | due 2026-12-01 (overdue)");
    expect(context).toContain("Latest update (2026-11-30, On track)");
    expect(statusDraftFrom({ status: "Exploding", done: "- 2 quotes in" }, "On track")).toEqual({ status: "On track", done: "- 2 quotes in", next: "", blockers: "" });
    expect(() => statusDraftFrom({ status: "At risk" }, "On track")).toThrow();
  });
});

describe("RAID, records and reports", () => {
  it("keeps the RAID log and linked meetings through save and load", () => {
    const project = createBAProject("Laptops", "procurement");
    project.raid = [{ id: "RAID-001", type: "Risk", description: "Price increase in January", impact: "Medium", owner: "", date: "2026-12-07", status: "Open", response: "Order in December" }];
    project.meetingIds = ["m1", "m1", "m2"];
    const [loaded] = normalizeBAState(JSON.parse(JSON.stringify({ projects: [project] }))).projects;
    expect(loaded.raid[0]).toMatchObject({ description: "Price increase in January", response: "Order in December" });
    expect(loaded.meetingIds).toEqual(["m1", "m2"]);
    expect(normalizeBAState({ projects: [{ id: "old", name: "Old" }] }).projects[0]).toMatchObject({ raid: [], meetingIds: [] });
  });

  it("gives Claude all the records and checks report and answer replies", async () => {
    const { answerFrom, projectRecords, reportFrom, reportInstruction } = await import("./projectAi");
    const project = createBAProject("Policy", "governance");
    project.findings = [{ id: "FIND-001", finding: "No MFA", control: "Enable MFA", risk: "High", owner: "Alex", dueDate: "", status: "Open", notes: "" }];
    project.discoveryNotes = "Board wants it by Q1";
    const records = projectRecords(project, "2026-12-07");
    expect(records).toContain("FIND-001: No MFA; control: Enable MFA; risk High");
    expect(records).toContain("Board wants it by Q1");
    expect(reportInstruction("Policy Draft", "2026-12-07")).toContain("Do not invent");
    expect(reportFrom({ content: "Policy Draft\n..." })).toBe("Policy Draft\n...");
    expect(() => reportFrom({})).toThrow();
    expect(answerFrom({ answer: "Not recorded.", basedOn: ["x", 3] })).toEqual({ answer: "Not recorded.", basedOn: ["x"] });
  });
});
