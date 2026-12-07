"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, Send, X } from "lucide-react";
import type { ProjectSummary, SendKind } from "@/features/it-projects/lib/projectLinks";

/** IT projects for pickers (desktop app). Empty when there are none or outside the desktop app. */
export function useProjectSummaries() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  useEffect(() => {
    let active = true;
    fetch("/api/project-links", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : { projects: [] })
      .then((body: { projects?: ProjectSummary[] }) => { if (active) setProjects(Array.isArray(body.projects) ? body.projects : []); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  return projects;
}

const KINDS: Array<{ value: SendKind; label: string; hint: string }> = [
  { value: "update", label: "Status update", hint: "Added to the project's Updates as what was done." },
  { value: "task", label: "Task", hint: "The first line becomes the task; the rest goes in its notes." },
  { value: "note", label: "Note / decision", hint: "Added to the project's notes and decisions, with today's date." },
];

/** Notebook → "Send to project": the note (or the selected part) becomes a project update, task or note. */
export function SendToProject({ text, date, onClose, onSent }: { text: string; date: string; onClose: () => void; onSent: (projectName: string) => void }) {
  const projects = useProjectSummaries();
  const [projectId, setProjectId] = useState("");
  const [kind, setKind] = useState<SendKind>("update");
  const [body, setBody] = useState(text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = projectId || projects[0]?.id || "";

  const send = async () => {
    if (!chosen || !body.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/project-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "send", projectId: chosen, kind, text: body, date }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not send it to the project.");
      onSent(projects.find((project) => project.id === chosen)?.name || "the project");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send it to the project.");
    } finally { setBusy(false); }
  };

  const field = "mt-1 w-full border border-vscode-border bg-vscode-editor px-2 py-1.5 text-xs text-vscode-text";
  return <section className="mt-2 border border-vscode-border bg-vscode-panel p-3 text-vscode-text" aria-label="Send to project">
    <div className="flex items-start justify-between gap-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-vscode-muted">Send to project</h3>
      <button type="button" aria-label="Close" onClick={onClose} className="text-vscode-muted hover:text-vscode-text"><X size={14} /></button>
    </div>
    {projects.length === 0 ? <p className="mt-2 text-xs text-vscode-muted">No IT projects yet. Create one in IT Projects first.</p> : <div className="mt-2 grid gap-2">
      <label className="text-[11px] font-semibold">Project<select aria-label="Project" className={field} value={chosen} onChange={(event) => setProjectId(event.target.value)}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
      <fieldset className="text-[11px]"><legend className="font-semibold">Add as</legend><div className="mt-1 flex flex-wrap gap-3">{KINDS.map((item) => <label key={item.value} className="inline-flex items-center gap-1" title={item.hint}><input type="radio" name="send-kind" checked={kind === item.value} onChange={() => setKind(item.value)} />{item.label}</label>)}</div><p className="mt-1 text-vscode-muted">{KINDS.find((item) => item.value === kind)?.hint}</p></fieldset>
      <label className="text-[11px] font-semibold">Text<textarea aria-label="Text to send" rows={4} className={`${field} resize-y`} value={body} onChange={(event) => setBody(event.target.value)} /></label>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex justify-end"><button type="button" disabled={busy || !body.trim()} onClick={() => void send()} className="inline-flex h-7 items-center gap-1 bg-vscode-accent px-2.5 text-[11px] font-semibold text-white hover:brightness-110 disabled:opacity-50">{busy ? <LoaderCircle size={12} className="animate-spin" /> : <Send size={12} />} Send</button></div>
    </div>}
  </section>;
}
