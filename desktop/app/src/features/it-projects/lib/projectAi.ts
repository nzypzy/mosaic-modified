// IT Projects → "Set up from context": Claude reads pasted context (an email, a request, notes) and proposes
// the brief, detail fields, phase dates and starter tasks. Nothing is applied until the user picks it.
import type { BABrief, BAProject, BAProjectStatus, BAWorkItem } from "@/features/it-projects/types/business-analysis";
import { FINDING_RISKS, RAID_TYPES, PROJECT_STATUSES, TYPE_DETAIL_FIELDS, newDetail, phaseKeyFor, templateLabel } from "./business-analysis";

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
  /** Procurement only. */
  items: Array<{ item: string; specs: string; quantity: string; unit: string; estimatedCost: string }>;
  quotations: Array<{ vendor: string; amount: string; reference: string; date: string; delivery: string; warranty: string }>;
  /** IT Governance only. */
  findings: Array<{ finding: string; control: string; risk: string; owner: string; dueDate: string }>;
  /** Every type: risks, assumptions, issues and decisions for the RAID log. */
  raid: Array<{ type: string; description: string; impact: string; owner: string; response: string }>;
};

/** What the project already holds, so Claude proposes changes and new items instead of repeating them. */
export function projectSnapshot(project: BAProject) {
  const b = project.brief;
  const lines = [
    `Brief: ${Object.entries({ objective: b.objective, scope: b.scope, owner: b.owner, sponsor: b.sponsor, startDate: b.startDate, targetDate: b.targetDate, priority: b.priority, status: b.status }).filter(([, value]) => value).map(([key, value]) => `${key}=${value}`).join("; ") || "empty"}`,
    `Details: ${project.details.filter((detail) => detail.value).map((detail) => `${detail.label}=${detail.value}`).join("; ") || "none filled"}`,
    `Tasks: ${(project.template === "dev" ? project.sprintBacklog.map((task) => `${task.taskName} (${task.status || "To Do"})`) : project.generalTasks.map((task) => `${task.task} (${task.status || "To Do"}${task.dueDate ? `, due ${task.dueDate}` : ""})`)).join("; ") || "none"}`,
  ];
  if (project.template === "procurement") {
    lines.push(`Items: ${project.procurementItems.map((item) => `${item.item} x${item.quantity || "?"}`).join("; ") || "none"}`);
    lines.push(`Quotations: ${project.quotations.map((quote) => `${quote.vendor} ${quote.amount}${quote.chosen === "Yes" ? " (chosen)" : ""}`).join("; ") || "none"}`);
  }
  if (project.template === "governance") lines.push(`Findings: ${project.findings.map((item) => `${item.finding} [${item.risk || "?"}, ${item.status || "Open"}]`).join("; ") || "none"}`);
  lines.push(`RAID log: ${project.raid.map((item) => `${item.type || "Risk"}: ${item.description} (${item.status || "Open"})`).join("; ") || "empty"}`);
  const latest = project.updates[0];
  if (latest) lines.push(`Latest update ${latest.date} (${latest.status}): done=${latest.done || "-"}; next=${latest.next || "-"}; blockers=${latest.blockers || "-"}`);
  return lines.join("\n");
}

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
- update: { done, next, blockers } summarising the current state, or null when the context does not describe progress.${project.template === "procurement" ? `
- items: array of { item, specs, quantity, unit, estimatedCost } for items to buy that are not already listed.
- quotations: array of { vendor, amount, reference, date (YYYY-MM-DD or ""), delivery, warranty } for vendor quotations in the context that are not already listed. Amount as written, with currency.` : ""}${project.template === "governance" ? `
- findings: array of { finding, control, risk (${FINDING_RISKS.map((r) => `"${r}"`).join(" | ")}), owner, dueDate (YYYY-MM-DD or "") } for gaps, risks or required actions that are not already listed.` : ""}
- raid: array of { type (${RAID_TYPES.map((t) => `"${t}"`).join(" | ")}), description, impact ("High" | "Medium" | "Low" | ""), owner, response } for risks, assumptions, open issues and decisions stated in the context that are not already in the RAID log.
The project already has the data below. Propose only changes and new information; do not repeat what is already there.
${projectSnapshot(project)}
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
  const list = (value: unknown, max: number) => (Array.isArray(value) ? value : []).slice(0, max).map((entry) => entry && typeof entry === "object" ? entry as Record<string, unknown> : {});
  const date = (value: unknown) => DATE.test(text(value, 10)) ? text(value, 10) : "";
  const items = project.template !== "procurement" ? [] : list(input.items, 30).flatMap((item) => {
    const name = text(item.item, 300);
    return name ? [{ item: name, specs: text(item.specs, 3000), quantity: text(item.quantity, 40), unit: text(item.unit, 40), estimatedCost: text(item.estimatedCost, 60) }] : [];
  });
  const quotations = project.template !== "procurement" ? [] : list(input.quotations, 20).flatMap((item) => {
    const vendor = text(item.vendor, 200);
    return vendor ? [{ vendor, amount: text(item.amount, 60), reference: text(item.reference, 120), date: date(item.date), delivery: text(item.delivery, 200), warranty: text(item.warranty, 200) }] : [];
  });
  const findings = project.template !== "governance" ? [] : list(input.findings, 30).flatMap((item) => {
    const finding = text(item.finding, 2000);
    const risk = FINDING_RISKS.includes(text(item.risk, 10)) ? text(item.risk, 10) : "";
    return finding ? [{ finding, control: text(item.control, 2000), risk, owner: text(item.owner, 120), dueDate: date(item.dueDate) }] : [];
  });
  const raid = list(input.raid, 20).flatMap((item) => {
    const description = text(item.description, 2000);
    const type = RAID_TYPES.includes(text(item.type, 20)) ? text(item.type, 20) : "Risk";
    const impact = ["High", "Medium", "Low"].includes(text(item.impact, 10)) ? text(item.impact, 10) : "";
    return description ? [{ type, description, impact, owner: text(item.owner, 120), response: text(item.response, 2000) }] : [];
  });
  return { brief, details, phases, tasks, update, items, quotations, findings, raid };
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
    ...proposal.items.map((_, index) => `item:${index}`),
    ...proposal.quotations.map((_, index) => `quote:${index}`),
    ...proposal.findings.map((_, index) => `finding:${index}`),
    ...proposal.raid.map((_, index) => `raid:${index}`),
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
  const appendRows = (existingRows: BAWorkItem[], prefix: string, key: string, rows: Array<Record<string, string>>) => {
    let last = Math.max(0, ...existingRows.map((row) => Number(new RegExp(`^${prefix}-(\\d+)$`).exec(row.id)?.[1] || 0)));
    const added = rows.flatMap((row, index) => selected.has(`${key}:${index}`) ? [{ id: `${prefix}-${String(++last).padStart(3, "0")}`, ...row } as BAWorkItem] : []);
    return [...existingRows, ...added];
  };
  const procurementItems = appendRows(project.procurementItems, "ITEM", "item", proposal.items.map((item) => ({ ...item, notes: "" })));
  const quotations = appendRows(project.quotations, "QUO", "quote", proposal.quotations.map((quote) => ({ ...quote, chosen: "", notes: "" })));
  const findings = appendRows(project.findings, "FIND", "finding", proposal.findings.map((item) => ({ ...item, status: "Open", notes: "" })));
  const raid = appendRows(project.raid, "RAID", "raid", proposal.raid.map((item) => ({ ...item, date: today, status: "Open" })));
  return { ...project, brief, details, [phaseKey]: phases, procurementItems, quotations, findings, raid, ...(dev ? { sprintBacklog: [...project.sprintBacklog, ...tasks] } : { generalTasks: [...project.generalTasks, ...tasks] }), updates };
}

// --- Draft a status update from the project's current records -------------------------------------------------

export type StatusDraft = { status: BAProjectStatus; done: string; next: string; blockers: string };

export function statusDraftInstruction(project: BAProject, today: string) {
  return `You draft a short status update for the IT project "${project.name}" (type: ${templateLabel(project.template)}). Today is ${today}.
The project's records are below. Compare them with the latest update (if any): "done" lists what is now finished or progressed that the latest update did not already report; "next" lists the next concrete steps (open tasks, due dates, the next phase); "blockers" lists overdue items, high-risk open findings or anything stuck ("" when none).
Return JSON: { status (${PROJECT_STATUSES.filter((s) => s !== "Not started").map((s) => `"${s}"`).join(" | ")}), done, next, blockers }. Use short lines starting with "- ". Use only facts from the records; do not invent progress.`;
}

/** The records Claude reads to draft the update. */
export function statusDraftContext(project: BAProject, today: string) {
  const phases = project[phaseKeyFor(project.template)].map((phase) => `${phase.name} (${phase.startDate || "?"} to ${phase.targetDate || "?"}): ${phase.deliverables.map((item) => `${item.done ? "[x]" : "[ ]"} ${item.label}`).join(", ")}`);
  const tasks = (project.template === "dev"
    ? project.sprintBacklog.map((task) => `${task.taskName || task.id} | ${task.status || "To Do"}${task.blockers ? ` | blockers: ${task.blockers}` : ""}`)
    : project.generalTasks.map((task) => `${task.task || task.id} | ${task.status || "To Do"}${task.owner ? ` | ${task.owner}` : ""}${task.dueDate ? ` | due ${task.dueDate}${task.status !== "Done" && task.dueDate < today ? " (overdue)" : ""}` : ""}`));
  const parts = [
    `Target date: ${project.brief.targetDate || "not set"} · current status: ${project.brief.status}`,
    `Timeline:\n${phases.join("\n")}`,
    `Tasks:\n${tasks.join("\n") || "none"}`,
  ];
  if (project.template === "procurement") {
    parts.push(`Items:\n${project.procurementItems.map((item) => `${item.item} x${item.quantity || "?"}`).join("\n") || "none"}`);
    parts.push(`Quotations:\n${project.quotations.map((quote) => `${quote.vendor} ${quote.amount}${quote.chosen === "Yes" ? " (chosen)" : ""}`).join("\n") || "none"}`);
  }
  if (project.template === "governance") parts.push(`Findings:\n${project.findings.map((item) => `${item.finding} | risk ${item.risk || "?"} | ${item.status || "Open"}${item.dueDate ? ` | due ${item.dueDate}` : ""}`).join("\n") || "none"}`);
  const latest = project.updates[0];
  parts.push(latest ? `Latest update (${latest.date}, ${latest.status}):\nDone: ${latest.done || "-"}\nNext: ${latest.next || "-"}\nBlockers: ${latest.blockers || "-"}` : "No earlier update.");
  return parts.join("\n\n");
}

export function statusDraftFrom(raw: unknown, fallback: BAProjectStatus): StatusDraft {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const status = PROJECT_STATUSES.includes(input.status as BAProjectStatus) && input.status !== "Not started" ? input.status as BAProjectStatus : fallback;
  const draft = { status, done: text(input.done, 3000), next: text(input.next, 3000), blockers: text(input.blockers, 3000) };
  if (!draft.done && !draft.next && !draft.blockers) throw new Error("Claude could not draft an update from this project's records yet.");
  return draft;
}

// --- Ask the project / write reports: answers come only from the project's own records ------------------------

/** Everything Claude may use about a project, as plain text. */
export function projectRecords(project: BAProject, today: string) {
  const b = project.brief;
  const parts = [
    `Project: ${project.name} (${templateLabel(project.template)})`,
    `Brief:\nObjective: ${b.objective || "-"}\nIn scope: ${b.scope || "-"}\nOut of scope: ${b.outOfScope || "-"}\nOwner: ${b.owner || "-"} · Sponsor: ${b.sponsor || "-"} · Start: ${b.startDate || "-"} · Target: ${b.targetDate || "-"} · Priority: ${b.priority || "-"} · Status: ${b.status}`,
    `Details:\n${project.details.filter((detail) => detail.value).map((detail) => `${detail.label}: ${detail.value}`).join("\n") || "none"}`,
    statusDraftContext(project, today),
    `Earlier updates:\n${project.updates.slice(1, 10).map((update) => `${update.date} (${update.status}) done: ${update.done || "-"}; next: ${update.next || "-"}; blockers: ${update.blockers || "-"}`).join("\n") || "none"}`,
    `RAID log:\n${project.raid.map((item) => `${item.id} ${item.type || "Risk"} [${item.impact || "?"}, ${item.status || "Open"}${item.owner ? `, ${item.owner}` : ""}${item.date ? `, ${item.date}` : ""}]: ${item.description}${item.response ? ` → ${item.response}` : ""}`).join("\n") || "empty"}`,
  ];
  if (project.template === "procurement") {
    parts.push(`Item details:\n${project.procurementItems.map((item) => `${item.item}: ${item.quantity || "?"} ${item.unit || ""}; specs: ${item.specs || "-"}; est. cost: ${item.estimatedCost || "-"}`).join("\n") || "none"}`);
    parts.push(`Quotation details:\n${project.quotations.map((quote) => `${quote.vendor}: ${quote.amount || "-"}; ref ${quote.reference || "-"}; dated ${quote.date || "-"}; delivery ${quote.delivery || "-"}; warranty ${quote.warranty || "-"}${quote.chosen === "Yes" ? "; CHOSEN" : ""}${quote.notes ? `; ${quote.notes}` : ""}`).join("\n") || "none"}`);
  }
  if (project.template === "governance") parts.push(`Finding details:\n${project.findings.map((item) => `${item.id}: ${item.finding}; control: ${item.control || "-"}; risk ${item.risk || "-"}; owner ${item.owner || "-"}; due ${item.dueDate || "-"}; ${item.status || "Open"}${item.notes ? `; ${item.notes}` : ""}`).join("\n") || "none"}`);
  if (project.template === "dev") parts.push(`Requirements:\n${project.requirements.map((item) => `${item.id} ${item.featureName || ""}: ${item.statement} (${item.priority || "unprioritised"}, ${item.implementationStatus}, ${item.verification})`).join("\n") || "none"}`);
  parts.push(`Notes and decisions:\n${project.discoveryNotes.trim() || "none"}`);
  return parts.join("\n\n").slice(0, 60_000);
}

export type ProjectAnswer = { answer: string; basedOn: string[] };

export function askInstruction(question: string, today: string) {
  return `You answer questions about one IT project using ONLY the project records provided as context. Today is ${today}.
Question: ${question}
Return JSON: { answer, basedOn }. "answer" is short and direct (plain text, "- " bullets allowed). "basedOn" lists the record parts you used (for example "Tasks", "RAID log", "Latest update", "Quotation details").
If the records do not contain the answer, say so plainly in "answer" and suggest what to record. Never guess or use outside knowledge about the organisation.`;
}

export function answerFrom(raw: unknown): ProjectAnswer {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const answer = text(input.answer, 6000);
  if (!answer) throw new Error("Claude did not return an answer.");
  return { answer, basedOn: (Array.isArray(input.basedOn) ? input.basedOn : []).map((item) => text(item, 80)).filter(Boolean).slice(0, 8) };
}

/** "Write with Claude": turns the template draft into a finished report using only the records. */
export function reportInstruction(kind: string, today: string) {
  return `You write a "${kind}" for an IT project. Today is ${today}.
The context has two parts: TEMPLATE DRAFT (the structure and headings to keep) and PROJECT RECORDS (the only facts you may use).
Write the finished report as plain text: keep the template's headings and order, replace placeholders with real content from the records, write short clear paragraphs and "- " bullets, and keep sign-off lines as they are.
Where the records have no information for a section, write "Not recorded yet." Do not invent names, amounts, dates or decisions.
Return JSON: { content }.`;
}

export function reportFrom(raw: unknown) {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const content = text(input.content, 100_000);
  if (!content) throw new Error("Claude did not return a report.");
  return content;
}
