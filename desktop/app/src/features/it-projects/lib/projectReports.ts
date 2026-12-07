// Reports for General, Procurement and IT Governance projects: editable drafts written from the project's own
// records (brief, details, updates, timeline, tasks and the type's tables). IT Development keeps its own set.
import type { BAProject, BAProjectTemplate, BAWorkItem } from "@/features/it-projects/types/business-analysis";
import { phaseKeyFor, templateLabel } from "./business-analysis";

export const REPORT_TEMPLATES: Record<Exclude<BAProjectTemplate, "dev">, string[]> = {
  general: ["Project Charter", "Status Report", "Project Closure Report"],
  procurement: ["Purchase Request", "Quotation Comparison", "Status Report", "Procurement Completion Report"],
  governance: ["Policy Draft", "Assessment Findings Report", "Compliance Status Report", "Status Report"],
};

export function reportTemplatesFor(template: Exclude<BAProjectTemplate, "dev">) {
  return REPORT_TEMPLATES[template];
}

const or = (value: string | undefined, fallback: string) => (value || "").trim() || fallback;
const signoff = "\n\nSign-off\nName: ______________________________\nRole: _______________________________\nDate: _______________________________";

/** Parses "₱1,250,000.50", "1.5M" or "PHP 12k" into a number (NaN when unreadable). */
export function parseAmount(value: string) {
  const match = /(-?[\d,]*\.?\d+)\s*([kKmM])?/.exec(value || "");
  if (!match) return Number.NaN;
  const base = Number(match[1].replace(/,/g, ""));
  const scale = match[2]?.toLowerCase() === "m" ? 1_000_000 : match[2]?.toLowerCase() === "k" ? 1_000 : 1;
  return base * scale;
}

function briefSection(project: BAProject) {
  const b = project.brief;
  return [
    `Objective\n${or(b.objective, "Add the project objective.")}`,
    `Scope\nIn scope: ${or(b.scope, "Not set")}\nOut of scope: ${or(b.outOfScope, "Not set")}`,
    `Owner: ${or(b.owner, "Not set")} · Sponsor / requester: ${or(b.sponsor, "Not set")}\nStart: ${or(b.startDate, "Not set")} · Target: ${or(b.targetDate, "Not set")} · Priority: ${or(b.priority, "Not set")} · Status: ${b.status}`,
  ].join("\n\n");
}

function detailsSection(project: BAProject) {
  const filled = project.details.filter((detail) => detail.value.trim());
  return `Details\n${filled.map((detail) => `${detail.label}: ${detail.value}`).join("\n") || "No details recorded."}`;
}

function timelineSection(project: BAProject) {
  const phases = project[phaseKeyFor(project.template)];
  return `Timeline\n${phases.map((phase) => `${phase.name}: ${phase.startDate || "start not set"} to ${phase.targetDate || "target not set"} (${phase.deliverables.filter((item) => item.done).length}/${phase.deliverables.length} done)`).join("\n")}`;
}

function tasksSection(project: BAProject, onlyOpen = false) {
  const rows = onlyOpen ? project.generalTasks.filter((task) => task.status !== "Done") : project.generalTasks;
  const lines = rows.map((item) => `${item.id}: ${item.task || "Untitled task"} (${item.status || "status not set"})${item.owner ? `; owner: ${item.owner}` : ""}${item.dueDate ? `; due ${item.dueDate}` : ""}`);
  return `${onlyOpen ? "Open tasks" : "Tasks / action items"}\n${lines.join("\n") || "None."}`;
}

function updatesSection(project: BAProject, count: number) {
  const lines = project.updates.slice(0, count).map((update) => [`${update.date} · ${update.status}`, update.done && `Done: ${update.done}`, update.next && `Next: ${update.next}`, update.blockers && `Blockers: ${update.blockers}`].filter(Boolean).join("\n"));
  return `${count === 1 ? "Latest update" : "Updates"}\n${lines.join("\n\n") || "No updates recorded."}`;
}

function itemsSection(project: BAProject) {
  const lines = project.procurementItems.map((item, index) => `${index + 1}. ${item.item || "Item"}: ${item.quantity || "?"} ${item.unit || "unit(s)"}${item.specs ? `\n   Specs: ${item.specs}` : ""}${item.estimatedCost ? `\n   Estimated cost: ${item.estimatedCost}` : ""}`);
  const total = project.procurementItems.map((item) => parseAmount(item.estimatedCost)).filter(Number.isFinite);
  return `Items requested\n${lines.join("\n") || "No items recorded."}${total.length ? `\n\nEstimated total: ${total.reduce((sum, value) => sum + value, 0).toLocaleString("en-US")}` : ""}`;
}

/** The quotations, cheapest first, with the chosen one marked. */
export function quotationComparison(quotations: BAWorkItem[]) {
  return [...quotations].sort((a, b) => {
    const left = parseAmount(a.amount);
    const right = parseAmount(b.amount);
    if (!Number.isFinite(left)) return 1;
    if (!Number.isFinite(right)) return -1;
    return left - right;
  });
}

function quotationsSection(project: BAProject) {
  const sorted = quotationComparison(project.quotations);
  const lines = sorted.map((quote, index) => `${index + 1}. ${quote.vendor || "Vendor"}: ${quote.amount || "amount not set"}${quote.chosen === "Yes" ? "  ← chosen" : ""}${quote.reference ? `; ref ${quote.reference}` : ""}${quote.date ? `; dated ${quote.date}` : ""}${quote.delivery ? `; delivery ${quote.delivery}` : ""}${quote.warranty ? `; warranty ${quote.warranty}` : ""}${quote.notes ? `\n   ${quote.notes}` : ""}`);
  const chosen = project.quotations.find((quote) => quote.chosen === "Yes");
  const lowest = sorted.find((quote) => Number.isFinite(parseAmount(quote.amount)));
  const recommendation = chosen
    ? `Recommended vendor: ${chosen.vendor || "(not named)"} at ${chosen.amount || "amount not set"}.${lowest && lowest.id !== chosen.id ? ` Not the lowest quotation (${lowest.vendor} at ${lowest.amount}); add the reason.` : " Lowest compliant quotation."}`
    : "Recommended vendor: not chosen yet.";
  return `Quotations (${project.quotations.length})\n${lines.join("\n") || "No quotations recorded."}\n\n${recommendation}`;
}

function findingsSection(project: BAProject, onlyOpen = false) {
  const rows = onlyOpen ? project.findings.filter((item) => item.status !== "Closed") : project.findings;
  const order = { High: 0, Medium: 1, Low: 2 } as Record<string, number>;
  const lines = [...rows].sort((a, b) => (order[a.risk] ?? 3) - (order[b.risk] ?? 3)).map((item) => `${item.id} [${item.risk || "risk not rated"}] ${item.finding || "Finding"}${item.control ? `\n   Control / action: ${item.control}` : ""}\n   Owner: ${item.owner || "not assigned"} · Due: ${item.dueDate || "not set"} · Status: ${item.status || "Open"}`);
  return `${onlyOpen ? "Open findings" : "Findings and controls"}\n${lines.join("\n") || "No findings recorded."}`;
}

export function findingCounts(project: BAProject) {
  const today = new Date().toISOString().slice(0, 10);
  const open = project.findings.filter((item) => item.status !== "Closed" && item.status !== "Risk accepted");
  return {
    total: project.findings.length, open: open.length,
    high: open.filter((item) => item.risk === "High").length,
    overdue: open.filter((item) => item.dueDate && item.dueDate < today).length,
    closed: project.findings.filter((item) => item.status === "Closed").length,
  };
}

/** The editable draft for a report. */
export function reportContent(kind: string, project: BAProject, prepared = new Date().toLocaleDateString()) {
  const head = `${kind}\n\nProject: ${project.name} (${templateLabel(project.template)})\nPrepared: ${prepared}`;
  const notes = `Notes and decisions\n${or(project.discoveryNotes, "Add notes and decisions.")}`;
  const sections: string[] = (() => {
    switch (kind) {
      case "Status Report": return [briefSection(project), updatesSection(project, 1), timelineSection(project), tasksSection(project, true), ...(project.template === "governance" ? [findingsSection(project, true)] : [])];
      case "Project Closure Report": return [briefSection(project), detailsSection(project), timelineSection(project), tasksSection(project), updatesSection(project, 3), "Lessons learned\nAdd what went well and what to improve."];
      case "Purchase Request": return [`Requested by: ${or(project.brief.sponsor, "Not set")}\nPurpose / justification\n${or(project.brief.objective, "Add why these items are needed.")}`, itemsSection(project), detailsSection(project), `Needed by: ${or(project.brief.targetDate, "Not set")}`];
      case "Quotation Comparison": return [itemsSection(project), quotationsSection(project), "Evaluation notes\nAdd how the quotations were compared (price, specs met, delivery, warranty, after-sales support)."];
      case "Procurement Completion Report": return [briefSection(project), itemsSection(project), quotationsSection(project), detailsSection(project), timelineSection(project), "Delivery and handover\nAdd delivery, inspection, asset tagging and handover notes."];
      case "Policy Draft": return [`Purpose\n${or(project.brief.objective, "Add the purpose of this policy.")}`, `Scope\n${or(project.brief.scope, "Add who and what this policy covers.")}`, detailsSection(project), "Policy statements\n1. Add the policy statements.", "Roles and responsibilities\nAdd who does what.", "Compliance and exceptions\nAdd how compliance is checked and how exceptions are approved.", `Review\nNext review: ${project.details.find((detail) => detail.label === "Next review date")?.value || "Not set"}`];
      case "Assessment Findings Report": {
        const counts = findingCounts(project);
        return [briefSection(project), `Summary\n${counts.total} finding(s): ${counts.open} open (${counts.high} high risk), ${counts.closed} closed, ${counts.overdue} overdue.`, findingsSection(project), "Recommendations\nAdd the recommended actions."];
      }
      case "Compliance Status Report": {
        const counts = findingCounts(project);
        return [detailsSection(project), `Compliance status\n${counts.closed} of ${counts.total} findings closed · ${counts.open} open · ${counts.high} high risk open · ${counts.overdue} overdue.`, findingsSection(project, true), updatesSection(project, 1), timelineSection(project)];
      }
      default: return [briefSection(project), detailsSection(project), timelineSection(project), tasksSection(project)];
    }
  })();
  const needsSignoff = ["Project Closure Report", "Purchase Request", "Procurement Completion Report", "Policy Draft"].includes(kind);
  return `${head}\n\n${[...sections, notes].join("\n\n")}${needsSignoff ? signoff : ""}`;
}

export type SheetSpec = { name: string; columns: Array<{ header: string; key: string; width: number }>; rows: Array<Record<string, string | number>> };

/** Spreadsheet export for non-development projects: summary, brief, the type's tables, tasks, timeline and updates. */
export function reportSheets(project: BAProject, today = new Date().toISOString().slice(0, 10)): SheetSpec[] {
  const open = project.generalTasks.filter((item) => item.status !== "Done");
  const summary: Array<Record<string, string | number>> = [
    { measure: "Project", value: project.name }, { measure: "Type", value: templateLabel(project.template) }, { measure: "Status", value: project.brief.status },
    { measure: "Tasks", value: project.generalTasks.length }, { measure: "Open tasks", value: open.length },
    { measure: "Overdue tasks", value: open.filter((item) => item.dueDate && item.dueDate < today).length }, { measure: "Done tasks", value: project.generalTasks.length - open.length },
  ];
  if (project.template === "procurement") summary.push({ measure: "Items", value: project.procurementItems.length }, { measure: "Quotations", value: project.quotations.length }, { measure: "Chosen vendor", value: project.quotations.find((quote) => quote.chosen === "Yes")?.vendor || "" });
  if (project.template === "governance") { const counts = findingCounts(project); summary.push({ measure: "Findings", value: counts.total }, { measure: "Open findings", value: counts.open }, { measure: "High risk open", value: counts.high }, { measure: "Overdue findings", value: counts.overdue }); }
  const b = project.brief;
  const sheets: SheetSpec[] = [
    { name: "Summary", columns: [{ header: "Measure", key: "measure", width: 30 }, { header: "Value", key: "value", width: 40 }], rows: summary },
    { name: "Brief", columns: [{ header: "Field", key: "field", width: 26 }, { header: "Value", key: "value", width: 70 }], rows: [
      { field: "Objective", value: b.objective }, { field: "In scope", value: b.scope }, { field: "Out of scope", value: b.outOfScope }, { field: "Owner", value: b.owner }, { field: "Sponsor / requester", value: b.sponsor },
      { field: "Start date", value: b.startDate }, { field: "Target date", value: b.targetDate }, { field: "Priority", value: b.priority }, { field: "Status", value: b.status },
      ...project.details.map((detail) => ({ field: detail.label, value: detail.value })),
    ] },
  ];
  if (project.template === "procurement") {
    sheets.push({ name: "Items", columns: [{ header: "ID", key: "id", width: 12 }, { header: "Item", key: "item", width: 30 }, { header: "Specifications", key: "specs", width: 44 }, { header: "Qty", key: "quantity", width: 8 }, { header: "Unit", key: "unit", width: 10 }, { header: "Est. cost", key: "estimatedCost", width: 16 }, { header: "Notes", key: "notes", width: 36 }], rows: project.procurementItems });
    sheets.push({ name: "Quotations", columns: [{ header: "ID", key: "id", width: 12 }, { header: "Vendor", key: "vendor", width: 28 }, { header: "Amount", key: "amount", width: 16 }, { header: "Reference", key: "reference", width: 18 }, { header: "Date", key: "date", width: 12 }, { header: "Delivery", key: "delivery", width: 18 }, { header: "Warranty", key: "warranty", width: 16 }, { header: "Chosen", key: "chosen", width: 10 }, { header: "Notes", key: "notes", width: 36 }], rows: quotationComparison(project.quotations) });
  }
  if (project.template === "governance") {
    sheets.push({ name: "Findings", columns: [{ header: "ID", key: "id", width: 12 }, { header: "Finding", key: "finding", width: 44 }, { header: "Control / action", key: "control", width: 40 }, { header: "Risk", key: "risk", width: 10 }, { header: "Owner", key: "owner", width: 20 }, { header: "Due", key: "dueDate", width: 12 }, { header: "Status", key: "status", width: 14 }, { header: "Notes", key: "notes", width: 36 }], rows: project.findings });
  }
  sheets.push(
    { name: "Tasks", columns: [{ header: "Task ID", key: "id", width: 12 }, { header: "Task", key: "task", width: 40 }, { header: "Owner", key: "owner", width: 20 }, { header: "Due Date", key: "dueDate", width: 14 }, { header: "Status", key: "status", width: 14 }, { header: "Priority", key: "priority", width: 12 }, { header: "Notes", key: "notes", width: 44 }], rows: project.generalTasks },
    { name: "Timeline", columns: [{ header: "Phase", key: "phase", width: 28 }, { header: "Start Date", key: "startDate", width: 14 }, { header: "Target Date", key: "targetDate", width: 14 }, { header: "Deliverables", key: "deliverables", width: 60 }], rows: project[phaseKeyFor(project.template)].map((phase) => ({ phase: phase.name, startDate: phase.startDate, targetDate: phase.targetDate, deliverables: phase.deliverables.map((item) => `${item.done ? "[x]" : "[ ]"} ${item.label}`).join("\n") })) },
    { name: "Updates", columns: [{ header: "Date", key: "date", width: 12 }, { header: "Status", key: "status", width: 12 }, { header: "Done", key: "done", width: 44 }, { header: "Next", key: "next", width: 44 }, { header: "Blockers", key: "blockers", width: 36 }], rows: project.updates.map(({ date, status, done, next, blockers }) => ({ date, status, done, next, blockers })) },
  );
  return sheets;
}
