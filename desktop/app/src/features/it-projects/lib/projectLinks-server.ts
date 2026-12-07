// Server side of the Project ↔ Notebook link: reads and writes the local IT Projects and Notebook (my-day) records.
import { getLocalRecord, listLocalRecords, saveLocalRecord } from "@/lib/localFirstDatabase";
import { formatDailyName } from "@/features/notebook/lib/notebookClickup";
import type { BAProject } from "@/features/it-projects/types/business-analysis";
import { normalizeBAState } from "./business-analysis";
import { setProjectTaskDone } from "./projectLinks";

const WORKSPACE_KEY = "it-projects.workspace";
type NotebookTask = Record<string, unknown> & { id?: unknown; projectId?: unknown; projectTaskId?: unknown };

export function loadProjects(): BAProject[] {
  const records = listLocalRecords<Record<string, unknown>>("it-projects").filter((record) => record.id !== WORKSPACE_KEY);
  return normalizeBAState({ projects: records.map((record) => record.data) }).projects;
}

export function loadProject(id: string): BAProject | null {
  const record = getLocalRecord<Record<string, unknown>>("it-projects", id);
  return record ? normalizeBAState({ projects: [record.data] }).projects[0] || null : null;
}

export function saveProject(project: BAProject) {
  saveLocalRecord("it-projects", { id: project.id, title: project.name || "IT Project", data: project as unknown as Record<string, unknown> });
}

/** Adds a task to a Notebook day. */
export function addNotebookTask(date: string, task: Record<string, unknown>) {
  const current = getLocalRecord<Record<string, unknown>>("my-day", date);
  const data = current?.data || { date };
  const tasks = Array.isArray(data.tasks) ? data.tasks as NotebookTask[] : [];
  saveLocalRecord("my-day", { id: date, title: current?.title || formatDailyName(date), data: { ...data, date, tasks: [...tasks, task] } });
}

/** Project task IDs that already have a Notebook copy (any day). */
export function linkedTaskIds(projectId: string) {
  const ids = new Set<string>();
  for (const record of listLocalRecords<Record<string, unknown>>("my-day")) {
    const tasks = Array.isArray(record.data.tasks) ? record.data.tasks as NotebookTask[] : [];
    for (const task of tasks) if (task.projectId === projectId && typeof task.projectTaskId === "string") ids.add(task.projectTaskId);
  }
  return ids;
}

/** Project → Notebook: completes (or reopens) the Notebook copies of project tasks whose Done state changed. */
export function syncNotebookFromProject(projectId: string, changes: Map<string, boolean>, today: string) {
  if (!changes.size) return 0;
  let updated = 0;
  for (const record of listLocalRecords<Record<string, unknown>>("my-day")) {
    const tasks = Array.isArray(record.data.tasks) ? record.data.tasks as NotebookTask[] : [];
    let changed = false;
    const next = tasks.map((task) => {
      if (task.projectId !== projectId || typeof task.projectTaskId !== "string" || !changes.has(task.projectTaskId)) return task;
      const done = changes.get(task.projectTaskId) === true;
      if ((task.completed === true) === done) return task;
      changed = true;
      updated += 1;
      return { ...task, completed: done, status: done ? "complete" : "to do", completedDate: done ? today : null };
    });
    if (changed) saveLocalRecord("my-day", { id: record.id, title: record.title, data: { ...record.data, tasks: next } });
  }
  return updated;
}

/** Notebook → Project: marks the linked project task Done or back to To Do. */
export function syncProjectFromNotebook(task: NotebookTask | undefined, done: boolean) {
  if (!task || typeof task.projectId !== "string" || typeof task.projectTaskId !== "string") return false;
  const project = loadProject(task.projectId);
  if (!project) return false;
  const next = setProjectTaskDone(project, task.projectTaskId, done);
  if (next === project) return false;
  saveProject(next);
  return true;
}
