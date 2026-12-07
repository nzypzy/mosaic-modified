import type { BABrief, BADetail, BAPhase, BAProject, BAProjectStatus, BAProjectTemplate, BAUpdate, BAWorkspaceState } from "@/features/it-projects/types/business-analysis";

export const BA_PHASES: Array<{ name: string; deliverables: string[] }> = [
  { name: "Discovery & Elicitation", deliverables: ["Problem statement", "As-Is process map", "Scope cutlines"] },
  { name: "Design & RTM Baseline", deliverables: ["BRD final", "FRD data specs", "Traceability baseline"] },
  { name: "Development & Sprints", deliverables: ["Core services", "Connectors", "API contracts"] },
  { name: "User Acceptance Testing", deliverables: ["Test scripts", "Defect triage", "Sign-off certificate"] },
  { name: "Deployment & Cutover", deliverables: ["Go-live runbook", "Data migration", "Release notes"] },
  { name: "Post-Go-Live & Hypercare", deliverables: ["PIR retrospective", "BAU handover"] },
];

export const GENERAL_PHASES: Array<{ name: string; deliverables: string[] }> = [
  { name: "Initiation", deliverables: ["Objective and scope agreed", "Sponsor / owner confirmed"] },
  { name: "Planning", deliverables: ["Plan and timeline", "Budget / resources confirmed"] },
  { name: "Execution", deliverables: ["Work delivered", "Progress updates shared"] },
  { name: "Monitoring & Control", deliverables: ["Status reviewed", "Changes and issues handled"] },
  { name: "Closure", deliverables: ["Handover / sign-off", "Lessons learned"] },
];

export const PROCUREMENT_PHASES: Array<{ name: string; deliverables: string[] }> = [
  { name: "Request & specs", deliverables: ["Request received / approved to canvass", "Specifications and quantity final"] },
  { name: "Quotations", deliverables: ["Quotations requested", "Quotations received"] },
  { name: "Evaluation", deliverables: ["Quotation comparison done", "Vendor recommended"] },
  { name: "Approval", deliverables: ["Budget approved", "Purchase approved"] },
  { name: "Purchase order", deliverables: ["PO issued", "Vendor confirmed delivery date"] },
  { name: "Delivery & inspection", deliverables: ["Items delivered", "Items inspected / accepted"] },
  { name: "Asset tagging & handover", deliverables: ["Assets tagged and recorded", "Handed over to users"] },
];

export const GOVERNANCE_PHASES: Array<{ name: string; deliverables: string[] }> = [
  { name: "Scoping", deliverables: ["Objective and scope agreed", "Framework / standard identified"] },
  { name: "Assessment / drafting", deliverables: ["Current state assessed", "Draft prepared"] },
  { name: "Review", deliverables: ["Stakeholder review done", "Comments addressed"] },
  { name: "Approval", deliverables: ["Approved and signed"] },
  { name: "Rollout & communication", deliverables: ["Communicated to affected teams", "Training / acknowledgement done"] },
  { name: "Monitoring / review", deliverables: ["Compliance checked", "Next review scheduled"] },
];

export const GENERAL_TASK_FIELDS = ["task", "owner", "dueDate", "status", "priority", "notes"] as const;
export const PROCUREMENT_ITEM_FIELDS = ["item", "specs", "quantity", "unit", "estimatedCost", "notes"] as const;
export const QUOTATION_FIELDS = ["vendor", "amount", "reference", "date", "delivery", "warranty", "chosen", "notes"] as const;
export const FINDING_FIELDS = ["finding", "control", "risk", "owner", "dueDate", "status", "notes"] as const;
export const FINDING_RISKS = ["High", "Medium", "Low"];
export const RAID_FIELDS = ["type", "description", "impact", "owner", "date", "status", "response"] as const;
export const RAID_TYPES = ["Risk", "Assumption", "Issue", "Decision"];
export const RAID_STATUSES = ["Open", "Monitoring", "Closed"];
export const FINDING_STATUSES = ["Open", "In progress", "Closed", "Risk accepted"];

export const PROJECT_TEMPLATES: Array<{ value: BAProjectTemplate; label: string; description: string }> = [
  { value: "general", label: "General", description: "Overview, timeline, updates, tasks and reports" },
  { value: "dev", label: "IT Development", description: "Product & sprint backlogs, RTM, design, process and deployment" },
  { value: "procurement", label: "Procurement", description: "Request, quotations, approval, PO, delivery and asset tagging" },
  { value: "governance", label: "IT Governance", description: "Policies, assessments and compliance: review, approval, rollout" },
];

export const PROJECT_STATUSES: BAProjectStatus[] = ["Not started", "On track", "At risk", "Off track", "On hold", "Done"];

/** Detail fields each type starts with (empty; the user or the AI fills them in, and can add or remove any). */
export const TYPE_DETAIL_FIELDS: Record<BAProjectTemplate, string[]> = {
  general: [],
  dev: ["System / application", "Users / departments", "Go-live date"],
  procurement: ["Items and quantity", "Specifications", "Budget", "Chosen vendor", "PO number", "Delivery date", "Warranty"],
  governance: ["Framework / standard", "Policy owner", "Approvers", "Effective date", "Next review date", "Affected departments"],
};

export function isProjectTemplate(value: unknown): value is BAProjectTemplate {
  return value === "general" || value === "dev" || value === "procurement" || value === "governance";
}

export function templateLabel(template: BAProjectTemplate) {
  return PROJECT_TEMPLATES.find((item) => item.value === template)?.label || "General";
}

/** Which timeline a type uses. */
export function phaseKeyFor(template: BAProjectTemplate): "phases" | "generalPhases" | "procurementPhases" | "governancePhases" {
  return template === "dev" ? "phases" : template === "procurement" ? "procurementPhases" : template === "governance" ? "governancePhases" : "generalPhases";
}

export const EMPTY_BRIEF: BABrief = { objective: "", scope: "", outOfScope: "", owner: "", sponsor: "", startDate: "", targetDate: "", priority: "", status: "Not started" };

export function newDetail(label: string, value = ""): BADetail {
  return { id: crypto.randomUUID(), label, value };
}

/** Adds the type's default detail fields that the project does not have yet (keeps everything already there). */
export function withTypeDefaults(project: BAProject, template: BAProjectTemplate): BAProject {
  const existing = new Set(project.details.map((detail) => detail.label.trim().toLowerCase()));
  const added = TYPE_DETAIL_FIELDS[template].filter((label) => !existing.has(label.toLowerCase())).map((label) => newDetail(label));
  return { ...project, template, details: [...project.details, ...added] };
}

function blankPhases(templates: Array<{ name: string; deliverables: string[] }>): BAPhase[] {
  return templates.map((phase) => ({ name: phase.name, startDate: "", targetDate: "", deliverables: phase.deliverables.map((label) => ({ label, done: false })) }));
}

export const BA_MIN_COLUMN_WIDTHS = [100, 220, 100, 115, 240, 280, 110, 140, 150, 220];
export const DEFAULT_BA_COLUMN_WIDTHS = [110, 240, 110, 125, 260, 300, 120, 160, 175, 240];
export const EMPTY_BA_STATE: BAWorkspaceState = { projects: [], tableColumnWidths: DEFAULT_BA_COLUMN_WIDTHS };

export function createBAProject(name = "New project", template: BAProjectTemplate = "general"): BAProject {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), name, template, description: "", discoveryNotes: "", requirements: [], sprintBacklog: [], systemDesign: [], endToEndProcess: [], deployments: [],
    phases: blankPhases(BA_PHASES),
    generalTasks: [], procurementItems: [], quotations: [], findings: [], raid: [], meetingIds: [],
    generalPhases: blankPhases(GENERAL_PHASES),
    procurementPhases: blankPhases(PROCUREMENT_PHASES),
    governancePhases: blankPhases(GOVERNANCE_PHASES),
    brief: { ...EMPTY_BRIEF },
    details: TYPE_DETAIL_FIELDS[template].map((label) => newDetail(label)),
    updates: [],
    documents: [], createdAt: now, updatedAt: now,
  };
}

export function normalizeBAState(value: unknown): BAWorkspaceState {
  if (!value || typeof value !== "object" || !Array.isArray((value as { projects?: unknown }).projects)) return EMPTY_BA_STATE;
  const rawState = value as { projects: unknown[]; tableColumnWidths?: unknown };
  const source = rawState.projects.slice(0, 50);
  const rawWidths = Array.isArray(rawState.tableColumnWidths) ? rawState.tableColumnWidths : null;
  const tableColumnWidths = rawWidths
    ? DEFAULT_BA_COLUMN_WIDTHS.map((fallback, index) => Math.max(BA_MIN_COLUMN_WIDTHS[index], Math.min(720, Number.isFinite(Number(rawWidths[index])) ? Number(rawWidths[index]) : fallback)))
    : [...DEFAULT_BA_COLUMN_WIDTHS];
  const text = (value: unknown, limit = 500) => typeof value === "string" ? value.slice(0, limit) : "";
  const categories = ["Functional", "Non-Functional", "Technical", "Compliance", "Business"];
  const priorities = ["Must Have", "Should Have", "Could Have", "Won't Have"];
  const statuses = ["Passed", "In Dev", "Not Tested", "Blocked"];
  const records = (value: unknown, fields: string[]) => Array.isArray(value) ? value.slice(0, 1000).flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const record = entry as Record<string, unknown>;
    const id = text(record.id, 80) || `row-${index + 1}`;
    return [{ id, ...Object.fromEntries(fields.map((field) => [field, text(record[field], 5000)])) }];
  }) : [];
    const normalizedAt = new Date().toISOString();
  const projects = source.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== "string" || typeof item.name !== "string") return [];
    const rawRequirements = Array.isArray(item.requirements) ? item.requirements.slice(0, 1000) : [];
    const requirements = rawRequirements.flatMap((rawRequirement) => {
      if (!rawRequirement || typeof rawRequirement !== "object") return [];
      const req = rawRequirement as Record<string, unknown>;
      if (typeof req.id !== "string") return [];
      const createdAt = text(req.createdAt, 40) || normalizedAt;
      const rawTasks = Array.isArray(req.tasks) ? req.tasks.slice(0, 100) : [];
      const tasks = rawTasks.flatMap((rawTask, index) => {
        if (!rawTask || typeof rawTask !== "object") return [];
        const task = rawTask as Record<string, unknown>;
        if (typeof task.title !== "string") return [];
        const rawClickUpTask = task.clickUpTask && typeof task.clickUpTask === "object" ? task.clickUpTask as Record<string, unknown> : null;
        const clickUpTask = rawClickUpTask && typeof rawClickUpTask.id === "string" && typeof rawClickUpTask.listId === "string"
          ? { id: text(rawClickUpTask.id, 80), url: text(rawClickUpTask.url, 500), listId: text(rawClickUpTask.listId, 80), listName: text(rawClickUpTask.listName, 200) }
          : undefined;
        return [{ id: text(task.id, 80) || `${text(req.id, 40)}-task-${index + 1}`, title: text(task.title, 500), done: task.done === true, ...(clickUpTask ? { clickUpTask } : {}) }];
      });
      const legacyMilestone = text(req.milestone, 300);
      if (!tasks.length && legacyMilestone) tasks.push({ id: `${text(req.id, 40)}-legacy-task`, title: legacyMilestone, done: false });
      return [{
        id: text(req.id, 40), createdAt, updatedAt: text(req.updatedAt, 40) || createdAt, statement: text(req.statement, 5000), featureName: text(req.featureName, 500), complexity: text(req.complexity, 100), implementationStatus: text(req.implementationStatus, 100) || "Not Started", technicalFeature: text(req.technicalFeature, 1000), testCaseId: text(req.testCaseId, 200), mappingStatus: text(req.mappingStatus, 100) || "Unmapped", businessImpact: text(req.businessImpact, 3000),
        category: categories.includes(String(req.category)) ? req.category as BAProject["requirements"][number]["category"] : "Business",
        priority: req.priority === "" ? "" : priorities.includes(String(req.priority)) ? req.priority as BAProject["requirements"][number]["priority"] : "Must Have",
        userStory: text(req.userStory, 5000), acceptanceCriteria: text(req.acceptanceCriteria, 10000),
        testCase: text(req.testCase, 500), verification: statuses.includes(String(req.verification)) ? req.verification as BAProject["requirements"][number]["verification"] : "Not Tested",
        tasks,
      }];
    });
    const normalizePhases = (rawValue: unknown, templates: Array<{ name: string; deliverables: string[] }>) => {
      const rawPhases = Array.isArray(rawValue) ? rawValue : [];
      return templates.map((template) => {
        const phase = rawPhases.find((entry) => Boolean(entry && typeof entry === "object" && (entry as Record<string, unknown>).name === template.name)) as Record<string, unknown> | undefined;
        const rawDeliverables = Array.isArray(phase?.deliverables) ? phase.deliverables : [];
        return {
          name: template.name, startDate: text(phase?.startDate, 20), targetDate: text(phase?.targetDate, 20),
          deliverables: template.deliverables.map((label) => {
            const saved = rawDeliverables.find((entry) => Boolean(entry && typeof entry === "object" && (entry as Record<string, unknown>).label === label)) as Record<string, unknown> | undefined;
            return { label, done: saved?.done === true };
          }),
        };
      });
    };
    const phases = normalizePhases(item.phases, BA_PHASES);
    const generalPhases = normalizePhases(item.generalPhases, GENERAL_PHASES);
    const procurementPhases = normalizePhases(item.procurementPhases, PROCUREMENT_PHASES);
    const governancePhases = normalizePhases(item.governancePhases, GOVERNANCE_PHASES);
    // Projects saved before project types existed were all development projects.
    const template: BAProjectTemplate = isProjectTemplate(item.template) ? item.template : "dev";
    const rawBrief = item.brief && typeof item.brief === "object" ? item.brief as Record<string, unknown> : {};
    const brief: BABrief = {
      // Older projects kept a short description; it becomes the objective.
      objective: text(rawBrief.objective, 5000) || text(item.description, 5000),
      scope: text(rawBrief.scope, 5000), outOfScope: text(rawBrief.outOfScope, 5000),
      owner: text(rawBrief.owner, 200), sponsor: text(rawBrief.sponsor, 200),
      startDate: text(rawBrief.startDate, 10), targetDate: text(rawBrief.targetDate, 10),
      priority: ["High", "Medium", "Low"].includes(String(rawBrief.priority)) ? rawBrief.priority as BABrief["priority"] : "",
      status: PROJECT_STATUSES.includes(rawBrief.status as BAProjectStatus) ? rawBrief.status as BAProjectStatus : "Not started",
    };
    const details: BADetail[] = Array.isArray(item.details) ? item.details.slice(0, 100).flatMap((raw) => {
      if (!raw || typeof raw !== "object") return [];
      const detail = raw as Record<string, unknown>;
      const label = text(detail.label, 120).trim();
      return label ? [{ id: text(detail.id, 80) || crypto.randomUUID(), label, value: text(detail.value, 5000) }] : [];
    }) : [];
    const updates: BAUpdate[] = Array.isArray(item.updates) ? item.updates.slice(0, 500).flatMap((raw) => {
      if (!raw || typeof raw !== "object") return [];
      const update = raw as Record<string, unknown>;
      const date = text(update.date, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
      return [{
        id: text(update.id, 80) || crypto.randomUUID(), date,
        status: PROJECT_STATUSES.includes(update.status as BAProjectStatus) ? update.status as BAProjectStatus : "On track",
        done: text(update.done, 10_000), next: text(update.next, 10_000), blockers: text(update.blockers, 10_000),
        createdAt: text(update.createdAt, 40) || normalizedAt,
      }];
    }) : [];
    const rawDocuments = Array.isArray(item.documents) ? item.documents.slice(0, 100) : [];
    const documents = rawDocuments.flatMap((rawDocument) => {
      if (!rawDocument || typeof rawDocument !== "object") return [];
      const doc = rawDocument as Record<string, unknown>;
      return typeof doc.id === "string" ? [{ id: text(doc.id, 40), title: text(doc.title, 200), kind: text(doc.kind, 100), content: text(doc.content, 100_000), updatedAt: text(doc.updatedAt, 40) }] : [];
    });
    return [{
      id: text(item.id, 40), name: text(item.name, 200), template, description: text(item.description, 5000),
      discoveryNotes: text(item.discoveryNotes, 100_000), requirements, phases, generalPhases, procurementPhases, governancePhases, documents,
      brief, details, updates,
      generalTasks: records(item.generalTasks, [...GENERAL_TASK_FIELDS]),
      procurementItems: records(item.procurementItems, [...PROCUREMENT_ITEM_FIELDS]),
      quotations: records(item.quotations, [...QUOTATION_FIELDS]),
      findings: records(item.findings, [...FINDING_FIELDS]),
      raid: records(item.raid, [...RAID_FIELDS]),
      meetingIds: Array.isArray(item.meetingIds) ? [...new Set(item.meetingIds.filter((id): id is string => typeof id === "string").map((id) => id.slice(0, 120)))].slice(0, 200) : [],
      sprintBacklog: records(item.sprintBacklog, ["taskName", "module", "priority", "status", "estimatedHours", "actualHours", "blockers"]),
      systemDesign: records(item.systemDesign, ["component", "function", "technology", "dataSource", "integrationPoint", "dependencies"]),
      endToEndProcess: records(item.endToEndProcess, ["step", "phase", "userAction", "systemLogic", "output", "tool"]),
      deployments: records(item.deployments, ["step", "phase", "actionItem", "environment", "owner", "rollbackPlan", "status"]),
      createdAt: text(item.createdAt, 40), updatedAt: text(item.updatedAt, 40),
    }];
  });
  return { projects, tableColumnWidths };
}

export function nextRequirementId(requirements: Array<{ id: string }>) {
  const max = requirements.reduce((value, requirement) => {
    const match = requirement.id.match(/^REQ-(\d+)$/i);
    return match ? Math.max(value, Number(match[1])) : value;
  }, 0);
  return `REQ-${String(max + 1).padStart(3, "0")}`;
}

export function requirementsFromNotes(notes: string, existing: BAProject["requirements"]): BAProject["requirements"] {
  const next = [...existing];
  const now = new Date().toISOString();
  for (const line of notes.split(/\r?\n/)) {
    const match = line.match(/^\s*@((?:REQ|NFR)-\d+)\s*(?::|-)?\s+(.+?)\s*$/i);
    if (!match) continue;
    const id = match[1].toUpperCase();
    const statement = match[2].trim();
    const index = next.findIndex((requirement) => requirement.id.toUpperCase() === id);
    if (index >= 0) next[index] = { ...next[index], statement, updatedAt: now };
    else next.push({ id, createdAt: now, updatedAt: now, statement, featureName: "", complexity: "", implementationStatus: "Not Started", technicalFeature: "", testCaseId: "", mappingStatus: "Unmapped", businessImpact: "", category: "Business", priority: "", userStory: "", acceptanceCriteria: "", testCase: "", verification: "Not Tested", tasks: [] });
  }
  return next;
}
