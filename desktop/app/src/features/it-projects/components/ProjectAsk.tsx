"use client";

import { useState, type FormEvent } from "react";
import { LoaderCircle, MessageSquareText } from "lucide-react";
import type { BAProject } from "@/features/it-projects/types/business-analysis";
import { answerFrom, askInstruction, projectRecords, type ProjectAnswer } from "../lib/projectAi";
import type { ProjectRunStructured } from "./ProjectBrief";

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Ask the project: Claude answers only from this project's records. */
export function ProjectAsk({ project, runStructured }: { project: BAProject; runStructured: ProjectRunStructured }) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<(ProjectAnswer & { question: string }) | null>(null);

  const ask = async (event: FormEvent) => {
    event.preventDefault();
    const asked = question.trim();
    if (!asked || busy) return;
    setBusy(true);
    setError("");
    try {
      const today = todayIso();
      setResult({ question: asked, ...answerFrom(await runStructured<unknown>(askInstruction(asked, today), projectRecords(project, today), { model: "sonnet", feature: "Ask the project" })) });
      setQuestion("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Claude could not answer.");
    } finally { setBusy(false); }
  };

  return <div className="border border-slate-200 bg-white p-4" aria-label="Ask the project">
    <h3 className="flex items-center gap-2 text-sm font-semibold text-[#003366]"><MessageSquareText size={15} /> Ask the project</h3>
    <p className="text-[11px] text-slate-500">Claude answers only from this project&apos;s records (brief, details, tasks, updates, RAID, notes and the type&apos;s tables).</p>
    <form onSubmit={ask} className="mt-2 flex gap-2">
      <input aria-label="Question about the project" value={question} onChange={(event) => setQuestion(event.target.value)} disabled={busy} placeholder="e.g. What is blocking delivery? Which vendor is cheapest?" className="min-h-9 min-w-0 flex-1 border border-slate-300 bg-white px-2 text-sm text-slate-800 focus:border-[#C9A33B] focus:outline-none" />
      <button type="submit" disabled={busy || !question.trim()} className="inline-flex min-h-9 items-center gap-1.5 bg-[#003366] px-3 text-xs font-semibold text-white disabled:opacity-50">{busy ? <LoaderCircle size={13} className="animate-spin" /> : null} Ask</button>
    </form>
    {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    {result && <div className="mt-3 border-t border-slate-100 pt-3">
      <p className="text-[11px] font-semibold text-slate-500">{result.question}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{result.answer}</p>
      {result.basedOn.length > 0 && <p className="mt-1 text-[10px] text-slate-500">Based on: {result.basedOn.join(", ")}</p>}
    </div>}
  </div>;
}
