"use client";

import { useEffect, useState } from "react";
import { CalendarCheck, CalendarPlus } from "lucide-react";
import type { BAWorkItem } from "@/features/it-projects/types/business-analysis";

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Project task IDs that already have a Notebook copy. Empty outside the desktop app. */
export function useLinkedTasks(projectId: string) {
  const [linked, setLinked] = useState<Set<string>>(new Set());
  useEffect(() => {
    let active = true;
    fetch(`/api/project-links?projectId=${encodeURIComponent(projectId)}`, { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : { linked: [] })
      .then((body: { linked?: unknown }) => { if (active) setLinked(new Set(Array.isArray(body.linked) ? body.linked.filter((id): id is string => typeof id === "string") : [])); })
      .catch(() => {});
    return () => { active = false; };
  }, [projectId]);
  return [linked, (id: string) => setLinked((current) => new Set(current).add(id))] as const;
}

/** "Add to My Day": puts a project task on today's Notebook page. Done there = done here. */
export function AddToMyDayButton({ projectId, task, linked, onLinked }: { projectId: string; task: BAWorkItem; linked: boolean; onLinked: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = task.task || task.taskName || "";
  if (linked) return <span title="This task is in your Notebook; marking it done there marks it done here" className="inline-flex h-8 w-8 items-center justify-center text-emerald-600"><CalendarCheck size={14} aria-label={`${task.id} is in My Day`} /></span>;
  const add = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/project-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "add-to-my-day", projectId, taskId: task.id, task, date: localToday() }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok && response.status !== 409) throw new Error(body.error || "Could not add it to My Day.");
      onLinked(task.id);
      window.dispatchEvent(new Event("mosaic-notebook-tasks-changed"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add it to My Day.");
    } finally { setBusy(false); }
  };
  return <button type="button" disabled={busy || !name.trim()} onClick={() => void add()} aria-label={`Add ${task.id} to My Day`} title={error || (name.trim() ? "Add to today's Notebook (My Day)" : "Name the task first")} className={`inline-flex h-8 w-8 items-center justify-center hover:bg-slate-100 disabled:opacity-40 ${error ? "text-red-600" : "text-[#31577D]"}`}><CalendarPlus size={14} /></button>;
}
