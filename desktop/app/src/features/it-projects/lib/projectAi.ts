// IT Projects → "Set up from context": Claude reads pasted context (an email, a request, notes) and proposes
// the brief, detail fields, phase dates and starter tasks. Nothing is applied until the user picks it.
import type { BABrief, BAProject, BAProjectStatus, BAWorkItem } from "@/features/it-projects/types/business-analysis";
import { PROJECT_STATUSES, TYPE_DETAIL_FIELDS, newDetail, phaseKeyFor, templateLabel } from "./business-analysis";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BRIEF_FIELDS = ["objective", "scope", "outOfScope", "owner", "sponsor", "startDate", "targetDate", "priority", "status"] as const;
type BriefField = (typeof BRIEF_FIELDS)[number];

export const BRIEF_LABELS: Record<BriefField, string> = {
  objective: "Objective", scope: "In scope", outOfScope: "Out of scope", owner: "Owner", sponsor: "Sponsor / requester",
  startDate: "Start date", targetDate: "Target date", priority: "Priority", status: "Status",
};

export type ProjectProposal = {
  brief: Array<{ field: BriefField; value: string }>;
  details: Array<{ label: string; value: string }>;
  phases: Array<{ name: string; startDate: string; targetDate: string }>;
  tasks: Array<{ task: string; owner: string; dueDate: string; priority: string }>;
  update: { done: string; next: string; blockers: string } | null;
};

export function contextInstruction(project: BAProject, today: string) {
  const phases = project[phaseKeyFor(project.template)].map((phase) => phase.name);
  const detailLabels = [...new Set([...TYPE_DETAIL_FIELDS[project.template], ...project.details.map((detail) => detail.label)])];
  return `You help set up an IT project in Mosaic from context the user pasted (an email, a request, notes or a meeting summary).
Project: "${project.name}" (type: ${templateLabel(project.template)}). Today is ${today}.
Return JSON with:
- brief: object with any of objective, scope, outOfScope, owner, sponsor, startDate (YYYY-MM-DD), targetDate (YYYY-MM-DD), priority ("High" | "Medium" | "Low"), status (${PROJECT_STATUSES.map((s) => `"${s}"`).join(" | ")}). Only fields the context supports.
- details: array of { label, value } project-specific facts. Prefer these labels when they apply: ${detailLabels.join(", ") || "(none)"}; add other labels only for facts that matter for this kind of project (for example quantities, references, vendors, amounts, dates). Values must come from the context.
- phases: array of { name, startDate, targetDate } using only these phase names: ${phases.join(", ")}. Only when the context gives or clearly implies dates.
- tasks: up to 8 concrete next tasks: { task, owner (or ""), dueDate (YYYY-MM-DD or ""), priority ("High" | "Medium" | "Low") }.
- update: { done, next, blockers } summarising the current state, or null when the context does not describe progress.
Do not invent names, amounts, dates or decisions. Leave out anything the context does not support.`;
}

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

/** Checks Claude's proposal against the project (valid fields, known phase names, real dates). */
export function proposalFrom(raw: unknown, project: BAProject): ProjectProposal {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const rawBrief = input.brief && typeof input.brief === "object" ? input.brief as Record<string, unknown> : {};
  const brief = BRIEF_FIELDS.flatMap((field) => {
    const value = text(rawBrief[field], 5000);
    if (!value) return [];
    if ((field === "startDate" || field === "targetDate") && !DATE.test(value)) return [];
    if (field === "priority" && !["High", "Medium", "Low"].includes(value)) return [];
    if (field === "status" && !PROJECT_STATUSES.includes(value as BAProjectStatus)) return [];
    if (value === String(project.brief[field] || "")) return [];
    return [{ field, value }];
  });
  const details = (Array.isArray(input.details) ? input.details : []).flatMap((entry) => {
    const item = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    const label = text(item.label, 120);
    const value = text(item.value, 5000);
    return label && value ? [{ label, value }] : [];
  }).slice(0, 30);
  const phaseNames = new Set(project[phaseKeyFor(project.template)].map((phase) => phase.name));
  const phases = (Array.isArray(input.phases) ? input.phases : []).flatMap((entry) => {
    const item = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    const name = text(item.name, 120);
    const startDate = DATE.test(text(item.startDate, 10)) ? text(item.startDate, 10) : "";
    const targetDate = DATE.test(text(item.targetDate, 10)) ? text(item.targetDate, 10) : "";
    return phaseNames.has(name) && (startDate || targetDate) ? [{ name, startDate, targetDate }] : [];
  });
  const tasks = (Array.isArray(input.tasks) ? input.tasks : []).flatMap((entry) => {
    const item = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    const task = text(item.task, 300);
    const dueDate = DATE.test(text(item.dueDate, 10)) ? text(item.dueDate, 10) : "";
    const priority = ["High", "Medium", "Low"].includes(text(item.priority, 10)) ? text(item.priority, 10) : "";
    return task ? [{ task, owner: text(item.owner, 120), dueDate, priority }] : [];
  }).slice(0, 8);
  const rawUpdate = input.update && typeof input.update === "object" ? input.update as Record<string, unknown> : null;
  const update = rawUpdate && (text(rawUpdate.done, 3000) || text(rawUpdate.next, 3000) || text(rawUpdate.blockers, 3000))
    ? { done: text(rawUpdate.done, 3000), next: text(rawUpdate.next, 3000), blockers: text(rawUpdate.blockers, 3000) }
    : null;
  return { brief, details, phases, tasks, update };
}

export type ProposalKey = string;

/** Stable keys so the review screen can tick items on and off. */
export function proposalKeys(proposal: ProjectProposal): ProposalKey[] {
  return [
    ...proposal.brief.map((item) => `brief:${item.field}`),
    ...proposal.details.map((_, index) => `detail:${index}`),
    ...proposal.phases.map((_, index) => `phase:${index}`),
    ...proposal.tasks.map((_, index) => `task:${index}`),
    ...(proposal.update ? ["update"] : []),
  ];
}

/** Applies the selected parts. Details with an existing label are filled in; others are added. */
export function applyProposal(project: BAProject, proposal: ProjectProposal, selected: Set<ProposalKey>, today: string): BAProject {
  const brief: BABrief = { ...project.brief };
  proposal.brief.forEach((item) => { if (selected.has(`brief:${item.field}`)) Object.assign(brief, { [item.field]: item.value }); });
  const details = [...project.details];
  proposal.details.forEach((item, index) => {
    if (!selected.has(`detail:${index}`)) return;
    const position = details.findIndex((detail) => detail.label.trim().toLowerCase() === item.label.toLowerCase());
    if (position >= 0) details[position] = { ...details[position], value: item.value };
    else details.push(newDetail(item.label, item.value));
  });
  const phaseKey = phaseKeyFor(project.template);
  const phases = project[phaseKey].map((phase) => {
    const index = proposal.phases.findIndex((item) => item.name === phase.name);
    if (index < 0 || !selected.has(`phase:${index}`)) return phase;
    const item = proposal.phases[index];
    return { ...phase, startDate: item.startDate || phase.startDate, targetDate: item.targetDate || phase.targetDate };
  });
  // IT Development projects keep their tasks in the sprint backlog; the other types use the task list.
  const dev = project.template === "dev";
  const existing = dev ? project.sprintBacklog : project.generalTasks;
  let next = Math.max(0, ...existing.map((task) => Number(/^TASK-(\d+)$/.exec(task.id)?.[1] || 0)));
  const tasks = proposal.tasks.flatMap((item, index): BAWorkItem[] => {
    if (!selected.has(`task:${index}`)) return [];
    const id = `TASK-${String(++next).padStart(3, "0")}`;
    return [dev
      ? { id, taskName: item.task, module: "", priority: item.priority, status: "To Do", estimatedHours: "", actualHours: "", blockers: "" }
      : { id, task: item.task, owner: item.owner, dueDate: item.dueDate, status: "To Do", priority: item.priority, notes: "" }];
  });
  const updates = proposal.update && selected.has("update")
    ? [{ id: crypto.randomUUID(), date: today, status: brief.status === "Not started" ? "On track" as const : brief.status, ...proposal.update, createdAt: new Date().toISOString() }, ...project.updates]
    : project.updates;
  return { ...project, brief, details, [phaseKey]: phases, ...(dev ? { sprintBacklog: [...project.sprintBacklog, ...tasks] } : { generalTasks: [...project.generalTasks, ...tasks] }), updates };
}
