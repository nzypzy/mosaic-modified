"use client";

import { useState, type ReactNode } from "react";
import { LoaderCircle, Plus, Sparkles, Trash2, X } from "lucide-react";
import type { BABrief, BAProject, BAProjectStatus, BAUpdate } from "@/features/it-projects/types/business-analysis";
import { PROJECT_STATUSES, newDetail, templateLabel } from "../lib/business-analysis";
import { BRIEF_LABELS, applyProposal, contextInstruction, proposalFrom, proposalKeys, statusDraftContext, statusDraftFrom, statusDraftInstruction, type ProjectProposal } from "../lib/projectAi";

export type ProjectRunStructured = <T>(instruction: string, context?: string, options?: { model?: "sonnet" | "opus" | "haiku"; feature?: string }) => Promise<T>;
type Update = (updater: (current: BAProject) => BAProject) => void;

const input = "mt-1 min-h-9 w-full min-w-0 border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 focus:border-[#C9A33B] focus:outline-none focus:ring-1 focus:ring-[#C9A33B]";
const label = "block min-w-0 text-[11px] font-semibold text-slate-600";

export const STATUS_STYLE: Record<BAProjectStatus, string> = {
  "Not started": "border-slate-300 bg-slate-100 text-slate-700",
  "On track": "border-emerald-500/50 bg-emerald-500/10 text-emerald-700",
  "At risk": "border-amber-500/50 bg-amber-500/10 text-amber-700",
  "Off track": "border-red-500/50 bg-red-500/10 text-red-700",
  "On hold": "border-slate-400 bg-slate-500/10 text-slate-700",
  Done: "border-sky-500/50 bg-sky-500/10 text-sky-700",
};

export function StatusBadge({ status }: { status: BAProjectStatus }) {
  return <span className={`inline-flex items-center border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS_STYLE[status]}`}>{status}</span>;
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Overview: the project brief (core facts) and project-specific details, with "Set up from context". */
export function ProjectBrief({ project, updateProject, runStructured }: { project: BAProject; updateProject: Update; runStructured?: ProjectRunStructured }) {
  const [contextOpen, setContextOpen] = useState(false);
  const setBrief = <K extends keyof BABrief>(key: K, value: BABrief[K]) => updateProject((current) => ({ ...current, brief: { ...current.brief, [key]: value } }));
  const setDetail = (id: string, key: "label" | "value", value: string) => updateProject((current) => ({ ...current, details: current.details.map((detail) => detail.id === id ? { ...detail, [key]: value } : detail) }));
  const removeDetail = (id: string) => updateProject((current) => ({ ...current, details: current.details.filter((detail) => detail.id !== id) }));
  const addDetail = () => updateProject((current) => ({ ...current, details: [...current.details, newDetail("")] }));
  const latest = project.updates[0];
  // A fresh project is "set up"; once it has a brief or updates, new emails and quotes are "added".
  const contextLabel = project.brief.objective.trim() || project.updates.length ? "Add context" : "Set up from context";

  return <section className="space-y-4" aria-label="Project brief">
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3">
      <div>
        <h2 className="font-serif text-xl font-bold italic text-[#003366]">Project brief</h2>
        <p className="mt-1 text-sm text-slate-600">What this {templateLabel(project.template)} project is, who it is for and where it stands.</p>
      </div>
      <div className="flex items-center gap-2">
        <StatusBadge status={project.brief.status} />
        {runStructured && <button type="button" onClick={() => setContextOpen(true)} className="inline-flex min-h-9 items-center gap-2 border border-[#003366] px-3 text-xs font-semibold text-[#003366] hover:bg-slate-50"><Sparkles size={14} /> {contextLabel}</button>}
      </div>
    </header>

    <div className="grid gap-3 border border-slate-200 bg-white p-4 lg:grid-cols-2">
      <label className={`${label} lg:col-span-2`}>Objective<textarea rows={2} aria-label="Objective" className={`${input} resize-y`} value={project.brief.objective} onChange={(e) => setBrief("objective", e.target.value)} placeholder="Why this project exists and what it should achieve" /></label>
      <label className={label}>In scope<textarea rows={2} aria-label="In scope" className={`${input} resize-y`} value={project.brief.scope} onChange={(e) => setBrief("scope", e.target.value)} /></label>
      <label className={label}>Out of scope<textarea rows={2} aria-label="Out of scope" className={`${input} resize-y`} value={project.brief.outOfScope} onChange={(e) => setBrief("outOfScope", e.target.value)} /></label>
      <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-4">
        <label className={label}>Owner<input aria-label="Owner" className={input} value={project.brief.owner} onChange={(e) => setBrief("owner", e.target.value)} /></label>
        <label className={label}>Sponsor / requester<input aria-label="Sponsor / requester" className={input} value={project.brief.sponsor} onChange={(e) => setBrief("sponsor", e.target.value)} /></label>
        <label className={label}>Start date<input type="date" aria-label="Start date" className={input} value={project.brief.startDate} onChange={(e) => setBrief("startDate", e.target.value)} /></label>
        <label className={label}>Target date<input type="date" aria-label="Target date" className={input} value={project.brief.targetDate} onChange={(e) => setBrief("targetDate", e.target.value)} /></label>
        <label className={label}>Priority<select aria-label="Priority" className={input} value={project.brief.priority} onChange={(e) => setBrief("priority", e.target.value as BABrief["priority"])}><option value="">Select</option>{["High", "Medium", "Low"].map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className={label}>Status<select aria-label="Status" className={input} value={project.brief.status} onChange={(e) => setBrief("status", e.target.value as BAProjectStatus)}>{PROJECT_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></label>
      </div>
    </div>

    <div className="border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#003366]">Details</h3>
          <p className="text-[11px] text-slate-500">Facts specific to this project. Rename, remove or add any.</p>
        </div>
        <button type="button" onClick={addDetail} className="inline-flex min-h-8 items-center gap-1.5 border border-slate-300 px-2.5 text-xs font-semibold text-[#003366] hover:bg-slate-50"><Plus size={13} /> Add detail</button>
      </div>
      {project.details.length === 0 && <p className="mt-3 text-xs text-slate-500">No details yet. Add one, or use {contextLabel}.</p>}
      <div className="mt-3 space-y-2">
        {project.details.map((detail) => <div key={detail.id} className="grid gap-2 sm:grid-cols-[minmax(140px,220px)_minmax(0,1fr)_auto]">
          <input aria-label="Detail name" className={`${input} mt-0 font-semibold`} value={detail.label} placeholder="Name, e.g. PO number" onChange={(e) => setDetail(detail.id, "label", e.target.value)} />
          <input aria-label={`${detail.label || "Detail"} value`} className={`${input} mt-0`} value={detail.value} onChange={(e) => setDetail(detail.id, "value", e.target.value)} />
          <button type="button" aria-label={`Remove ${detail.label || "detail"}`} onClick={() => removeDetail(detail.id)} className="inline-flex h-9 w-9 items-center justify-center text-slate-500 hover:bg-red-500/10 hover:text-red-600"><Trash2 size={14} /></button>
        </div>)}
      </div>
    </div>

    {latest && <div className="border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-[#003366]">Latest update · {latest.date}</h3><StatusBadge status={latest.status} /></div>
      {latest.next && <p className="mt-2 whitespace-pre-wrap text-xs text-slate-700"><span className="font-semibold">Next: </span>{latest.next}</p>}
      {latest.blockers && <p className="mt-1 whitespace-pre-wrap text-xs text-red-700"><span className="font-semibold">Blockers: </span>{latest.blockers}</p>}
    </div>}

    {contextOpen && runStructured && <ProjectContextSetup title={contextLabel} project={project} runStructured={runStructured} onClose={() => setContextOpen(false)} onApply={(next) => { updateProject(() => next); setContextOpen(false); }} />}
  </section>;
}

function ProposalItem({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: ReactNode }) {
  return <label className="flex items-start gap-2 border-b border-slate-100 py-1.5 text-xs last:border-0"><input type="checkbox" className="mt-0.5" checked={checked} onChange={onToggle} /><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</span></label>;
}

/** Paste context → Claude proposes → the user ticks what to apply. */
export function ProjectContextSetup({ title = "Set up from context", initialContext = "", project, runStructured, onClose, onApply }: { title?: string; initialContext?: string; project: BAProject; runStructured: ProjectRunStructured; onClose: () => void; onApply: (project: BAProject) => void }) {
  const [context, setContext] = useState(initialContext);
  const [state, setState] = useState<"idle" | "loading" | "review" | "error">("idle");
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<ProjectProposal | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const run = async () => {
    if (!context.trim()) return;
    setState("loading");
    setError("");
    try {
      const raw = await runStructured<unknown>(contextInstruction(project, todayIso()), context, { model: "sonnet", feature: "IT Projects setup" });
      const next = proposalFrom(raw, project);
      const keys = proposalKeys(next);
      if (!keys.length) throw new Error("Claude found nothing in this text to add to the project.");
      setProposal(next);
      setSelected(new Set(keys));
      setState("review");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The context could not be read.");
      setState("error");
    }
  };

  const toggle = (key: string) => setSelected((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });

  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#001A33]/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
    <div className="flex max-h-[90vh] w-full max-w-2xl flex-col border border-slate-200 bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[#003366]"><Sparkles size={15} /> {title}</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="text-slate-500 hover:text-slate-800"><X size={16} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {state !== "review" && <>
          <p className="text-xs text-slate-600">Paste an email, a request, a quotation, notes or a meeting summary about this project. Claude proposes changes to the brief, details, dates, tasks, risks and decisions{project.template === "procurement" ? ", items and quotations" : project.template === "governance" ? " and findings" : ""}, without repeating what is already there; you choose what to apply.</p>
          <textarea aria-label="Project context" rows={10} value={context} onChange={(e) => setContext(e.target.value)} disabled={state === "loading"} placeholder="e.g. Request from HR: 40 laptops and 40 phones for new hires by end of January, budget ₱1.5M…" className={`${input} resize-y`} />
          {state === "loading" && <p className="mt-2 flex items-center gap-2 text-xs text-slate-600"><LoaderCircle size={13} className="animate-spin" /> Claude is reading the context…</p>}
          {state === "error" && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
        </>}
        {state === "review" && proposal && <div className="space-y-4">
          {proposal.brief.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Brief</p>{proposal.brief.map((item) => <ProposalItem key={item.field} checked={selected.has(`brief:${item.field}`)} onToggle={() => toggle(`brief:${item.field}`)}><span className="font-semibold">{BRIEF_LABELS[item.field]}:</span> {item.value}</ProposalItem>)}</div>}
          {proposal.details.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Details</p>{proposal.details.map((item, index) => <ProposalItem key={index} checked={selected.has(`detail:${index}`)} onToggle={() => toggle(`detail:${index}`)}><span className="font-semibold">{item.label}:</span> {item.value}</ProposalItem>)}</div>}
          {proposal.phases.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Timeline</p>{proposal.phases.map((item, index) => <ProposalItem key={index} checked={selected.has(`phase:${index}`)} onToggle={() => toggle(`phase:${index}`)}><span className="font-semibold">{item.name}:</span> {[item.startDate && `start ${item.startDate}`, item.targetDate && `target ${item.targetDate}`].filter(Boolean).join(", ")}</ProposalItem>)}</div>}
          {proposal.tasks.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Tasks</p>{proposal.tasks.map((item, index) => <ProposalItem key={index} checked={selected.has(`task:${index}`)} onToggle={() => toggle(`task:${index}`)}>{item.task}<span className="text-slate-500">{[item.owner, item.dueDate && `due ${item.dueDate}`, item.priority].filter(Boolean).map((part) => ` · ${part}`).join("")}</span></ProposalItem>)}</div>}
          {proposal.items.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Items</p>{proposal.items.map((item, index) => <ProposalItem key={index} checked={selected.has(`item:${index}`)} onToggle={() => toggle(`item:${index}`)}><span className="font-semibold">{item.item}</span><span className="text-slate-500">{[item.quantity && `${item.quantity} ${item.unit}`.trim(), item.estimatedCost, item.specs].filter(Boolean).map((part) => ` · ${part}`).join("")}</span></ProposalItem>)}</div>}
          {proposal.quotations.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Quotations</p>{proposal.quotations.map((item, index) => <ProposalItem key={index} checked={selected.has(`quote:${index}`)} onToggle={() => toggle(`quote:${index}`)}><span className="font-semibold">{item.vendor}</span><span className="text-slate-500">{[item.amount, item.reference && `ref ${item.reference}`, item.date, item.delivery && `delivery ${item.delivery}`, item.warranty && `warranty ${item.warranty}`].filter(Boolean).map((part) => ` · ${part}`).join("")}</span></ProposalItem>)}</div>}
          {proposal.findings.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Findings</p>{proposal.findings.map((item, index) => <ProposalItem key={index} checked={selected.has(`finding:${index}`)} onToggle={() => toggle(`finding:${index}`)}>{item.risk && <span className="font-semibold">[{item.risk}] </span>}{item.finding}<span className="text-slate-500">{[item.control && `action: ${item.control}`, item.owner, item.dueDate && `due ${item.dueDate}`].filter(Boolean).map((part) => ` · ${part}`).join("")}</span></ProposalItem>)}</div>}
          {proposal.raid.length > 0 && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">RAID & decisions</p>{proposal.raid.map((item, index) => <ProposalItem key={index} checked={selected.has(`raid:${index}`)} onToggle={() => toggle(`raid:${index}`)}><span className="font-semibold">{item.type}{item.impact ? ` (${item.impact})` : ""}:</span> {item.description}<span className="text-slate-500">{[item.owner, item.response && `response: ${item.response}`].filter(Boolean).map((part) => ` · ${part}`).join("")}</span></ProposalItem>)}</div>}
          {proposal.update && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Update</p><ProposalItem checked={selected.has("update")} onToggle={() => toggle("update")}>{[proposal.update.done && `Done: ${proposal.update.done}`, proposal.update.next && `Next: ${proposal.update.next}`, proposal.update.blockers && `Blockers: ${proposal.update.blockers}`].filter(Boolean).join(" · ")}</ProposalItem></div>}
        </div>}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
        <button type="button" onClick={onClose} className="min-h-9 border border-slate-300 px-3 text-xs">Cancel</button>
        {state === "review" && proposal
          ? <button type="button" disabled={!selected.size} onClick={() => onApply(applyProposal(project, proposal, selected, todayIso()))} className="min-h-9 bg-[#003366] px-3 text-xs font-semibold text-white disabled:opacity-50">Apply {selected.size} selected</button>
          : <button type="button" disabled={!context.trim() || state === "loading"} onClick={() => void run()} className="inline-flex min-h-9 items-center gap-1.5 bg-[#003366] px-3 text-xs font-semibold text-white disabled:opacity-50"><Sparkles size={13} /> Read context</button>}
      </div>
    </div>
  </div>;
}

/** Updates tab: dated status updates (done / next / blockers / status), newest first. */
export function ProjectUpdates({ project, updateProject, runStructured }: { project: BAProject; updateProject: Update; runStructured?: ProjectRunStructured }) {
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [draft, setDraft] = useState<Omit<BAUpdate, "id" | "createdAt">>(() => ({ date: todayIso(), status: project.brief.status === "Not started" ? "On track" : project.brief.status, done: "", next: "", blockers: "" }));
  const canAdd = Boolean(draft.done.trim() || draft.next.trim() || draft.blockers.trim());
  const add = () => {
    if (!canAdd) return;
    updateProject((current) => ({
      ...current,
      brief: { ...current.brief, status: draft.status },
      updates: [{ ...draft, id: crypto.randomUUID(), createdAt: new Date().toISOString() }, ...current.updates].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    }));
    setDraft((current) => ({ ...current, done: "", next: "", blockers: "" }));
  };
  const remove = (id: string) => updateProject((current) => ({ ...current, updates: current.updates.filter((update) => update.id !== id) }));
  // Claude reads the project's records and fills the form; nothing is saved until "Add update".
  const draftWithClaude = async () => {
    if (!runStructured) return;
    setDrafting(true);
    setDraftError("");
    try {
      const today = todayIso();
      const raw = await runStructured<unknown>(statusDraftInstruction(project, today), statusDraftContext(project, today), { model: "sonnet", feature: "IT Projects status update" });
      const next = statusDraftFrom(raw, draft.status);
      setDraft((current) => ({ ...current, ...next }));
    } catch (reason) {
      setDraftError(reason instanceof Error ? reason.message : "The update could not be drafted.");
    } finally {
      setDrafting(false);
    }
  };

  return <section className="space-y-4" aria-label="Project updates">
    <header className="border-b border-slate-200 pb-3">
      <h2 className="font-serif text-xl font-bold italic text-[#003366]">Updates</h2>
      <p className="mt-1 text-sm text-slate-600">A dated log of progress: what was done, what is next, and what is blocking. The newest status becomes the project status.</p>
    </header>
    <div className="space-y-3 border border-slate-200 bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>Date<input type="date" aria-label="Update date" className={input} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label>
        <label className={label}>Status<select aria-label="Update status" className={input} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as BAProjectStatus })}>{PROJECT_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></label>
      </div>
      <label className={label}>Done<textarea rows={2} aria-label="Done" className={`${input} resize-y`} value={draft.done} onChange={(e) => setDraft({ ...draft, done: e.target.value })} placeholder="e.g. Received 2 of 3 quotations" /></label>
      <label className={label}>Next<textarea rows={2} aria-label="Next" className={`${input} resize-y`} value={draft.next} onChange={(e) => setDraft({ ...draft, next: e.target.value })} placeholder="e.g. Follow up Vendor C; prepare comparison" /></label>
      <label className={label}>Blockers<textarea rows={1} aria-label="Blockers" className={`${input} resize-y`} value={draft.blockers} onChange={(e) => setDraft({ ...draft, blockers: e.target.value })} /></label>
      {draftError && <p role="alert" className="text-xs text-red-700">{draftError}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">{runStructured && <button type="button" disabled={drafting} onClick={() => void draftWithClaude()} title="Claude reads the tasks, timeline and latest update and fills in this form for you to check" className="inline-flex min-h-9 items-center gap-1.5 border border-[#003366] px-3 text-xs font-semibold text-[#003366] hover:bg-slate-50 disabled:opacity-50">{drafting ? <LoaderCircle size={13} className="animate-spin" /> : <Sparkles size={13} />} {drafting ? "Drafting…" : "Draft with Claude"}</button>}<button type="button" disabled={!canAdd} onClick={add} className="inline-flex min-h-9 items-center gap-1.5 bg-[#003366] px-3 text-xs font-semibold text-white disabled:opacity-50"><Plus size={13} /> Add update</button></div>
    </div>
    {project.updates.length === 0 && <p className="border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs text-slate-500">No updates yet.</p>}
    <ol className="space-y-2">
      {project.updates.map((update) => <li key={update.id} className="border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-sm font-semibold text-[#003366]">{update.date} <StatusBadge status={update.status} /></span>
          <button type="button" aria-label={`Remove update of ${update.date}`} onClick={() => remove(update.id)} className="inline-flex h-8 w-8 items-center justify-center text-slate-500 hover:bg-red-500/10 hover:text-red-600"><Trash2 size={14} /></button>
        </div>
        {update.done && <p className="mt-2 whitespace-pre-wrap text-xs text-slate-700"><span className="font-semibold">Done: </span>{update.done}</p>}
        {update.next && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700"><span className="font-semibold">Next: </span>{update.next}</p>}
        {update.blockers && <p className="mt-1 whitespace-pre-wrap text-xs text-red-700"><span className="font-semibold">Blockers: </span>{update.blockers}</p>}
      </li>)}
    </ol>
  </section>;
}
