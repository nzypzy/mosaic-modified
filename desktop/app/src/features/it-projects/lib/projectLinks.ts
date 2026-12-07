// Project ↔ Notebook links. A project task is stored once, in its project; the Notebook holds a linked copy for the
// day you work on it (projectId + projectTaskId). Done in one place = done in the other (synced by the API routes).
import type { BAProject, BAUpdate, BAWorkItem } from "@/features/it-projects/types/business-analysis";

export type ProjectTaskSummary = { id: string; name: string; status: string; dueDate: string; priority: string };
export type ProjectSummary = { id: string; name: string; template: BAProject["template"]; tasks: ProjectTaskSummary[] };
export type SendKind = "task" | "update" | "note";

const isDev = (project: BAProject) => project.template === "dev";
const tasksOf = (project: BAProject) => isDev(project) ? project.sprintBacklog : project.generalTasks;
export const taskName = (task: BAWorkItem) => task.task || task.taskName || task.id;

export function projectSummary(project: BAProject): ProjectSummary {
  return {
    id: project.id, name: project.name, template: project.template,
    tasks: tasksOf(project).map((task) => ({ id: task.id, name: taskName(task), status: task.status || "To Do", dueDate: task.dueDate || "", priority: task.priority || "" })),
  };
}

export function findProjectTask(project: BAProject, taskId: string) {
  return tasksOf(project).find((task) => task.id === taskId) || null;
}

/** Marks a project task Done, or back to To Do (keeps "In Progress"/"Blocked" when it was not Done). */
export function setProjectTaskDone(project: BAProject, taskId: string, done: boolean): BAProject {
  const key = isDev(project) ? "sprintBacklog" : "generalTasks";
  let changed = false;
  const rows = project[key].map((task) => {
    if (task.id !== taskId) return task;
    const status = done ? "Done" : task.status === "Done" ? "To Do" : task.status;
    if (status === task.status) return task;
    changed = true;
    return { ...task, status };
  });
  return changed ? { ...project, [key]: rows, updatedAt: new Date().toISOString() } : project;
}

/** Adds a task to the project's task list (sprint backlog for IT Development). Returns the new task's ID. */
export function addProjectTask(project: BAProject, input: { name: string; dueDate?: string; priority?: string; notes?: string }): { project: BAProject; taskId: string } {
  const key = isDev(project) ? "sprintBacklog" : "generalTasks";
  const last = Math.max(0, ...project[key].map((task) => Number(/^TASK-(\d+)$/.exec(task.id)?.[1] || 0)));
  const taskId = `TASK-${String(last + 1).padStart(3, "0")}`;
  const row: BAWorkItem = isDev(project)
    ? { id: taskId, taskName: input.name, module: "", priority: "", status: "To Do", estimatedHours: "", actualHours: "", blockers: input.notes || "" }
    : { id: taskId, task: input.name, owner: "", dueDate: input.dueDate || "", status: "To Do", priority: input.priority || "", notes: input.notes || "" };
  return { project: { ...project, [key]: [...project[key], row], updatedAt: new Date().toISOString() }, taskId };
}

/** "Send to project" from a Notebook note: as a task, a dated update, or a dated note in "Notes and decisions". */
export function sendToProject(project: BAProject, kind: SendKind, text: string, date: string): BAProject {
  const clean = text.trim();
  if (!clean) return project;
  if (kind === "task") return addProjectTask(project, { name: clean.split(/\r?\n/)[0].slice(0, 300), notes: clean.includes("\n") ? clean : "" }).project;
  if (kind === "update") {
    const update: BAUpdate = { id: crypto.randomUUID(), date, status: project.brief.status === "Not started" ? "On track" : project.brief.status, done: clean, next: "", blockers: "", createdAt: new Date().toISOString() };
    return { ...project, updates: [update, ...project.updates].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)), updatedAt: new Date().toISOString() };
  }
  const notes = project.discoveryNotes.trim();
  return { ...project, discoveryNotes: `${notes ? `${notes}\n\n` : ""}${date} (from Notebook)\n${clean}`, updatedAt: new Date().toISOString() };
}

/** The Notebook task created from a project task ("Add to My Day"). */
export function notebookTaskFor(project: BAProject, task: BAWorkItem, date: string, listId: string) {
  return {
    id: crypto.randomUUID(), name: taskName(task), description: [`Project: ${project.name}`, task.notes || task.blockers || ""].filter(Boolean).join("\n"),
    status: task.status === "Done" ? "complete" : "to do", completed: task.status === "Done",
    priority: task.priority === "High" || task.priority === "Must Have" ? "high" : null,
    dueDate: task.dueDate || null, listId, createdDate: date, scheduledDate: date, url: "",
    projectId: project.id, projectTaskId: task.id, projectName: project.name,
  };
}

/** Project task IDs whose Done state changed between two saves (used to update linked Notebook tasks). */
export function changedDoneStates(before: BAProject | null, after: BAProject): Map<string, boolean> {
  const previous = new Map((before ? tasksOf(before) : []).map((task) => [task.id, task.status === "Done"]));
  const changes = new Map<string, boolean>();
  for (const task of tasksOf(after)) {
    const done = task.status === "Done";
    if (previous.has(task.id) && previous.get(task.id) !== done) changes.set(task.id, done);
  }
  return changes;
}
