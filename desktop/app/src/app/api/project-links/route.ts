import { NextRequest, NextResponse } from "next/server";
import { isValidDate } from "@/features/notebook/lib/notebookClickup";
import { addProjectTask, findProjectTask, notebookTaskFor, projectSummary, sendToProject, type SendKind } from "@/features/it-projects/lib/projectLinks";
import { addNotebookTask, linkedTaskIds, loadProject, loadProjects, saveProject } from "@/features/it-projects/lib/projectLinks-server";
import { getLocalRecord } from "@/lib/localFirstDatabase";

export const dynamic = "force-dynamic";

// Project ↔ Notebook links (desktop only; everything stays in the local Mosaic Data folder).
const desktopOnly = () => process.env.MOSAIC_DESKTOP === "1" ? null : NextResponse.json({ error: "Project links work in the desktop app only." }, { status: 404 });

function notebookListExists(listId: string) {
  if (listId === "my-tasks") return true;
  const record = getLocalRecord<{ lists?: Array<{ id?: unknown }> }>("tasks", "notebook-lists");
  return Array.isArray(record?.data.lists) && record.data.lists.some((list) => list?.id === listId);
}

export async function GET(req: NextRequest) {
  const denied = desktopOnly();
  if (denied) return denied;
  try {
    const projectId = req.nextUrl.searchParams.get("projectId");
    if (projectId) return NextResponse.json({ linked: [...linkedTaskIds(projectId)] }, { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ projects: loadProjects().map(projectSummary) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Project links] Load failed:", error);
    return NextResponse.json({ error: "Projects could not load." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const denied = desktopOnly();
  if (denied) return denied;
  try {
    const body = await req.json() as Record<string, unknown>;
    const date = String(body.date || "");
    if (!isValidDate(date)) return NextResponse.json({ error: "A valid day is required." }, { status: 400 });
    const project = loadProject(String(body.projectId || ""));
    if (!project) return NextResponse.json({ error: "That project could not be found." }, { status: 404 });
    const listId = String(body.listId || "my-tasks");
    if (!notebookListExists(listId)) return NextResponse.json({ error: "Choose an existing Notebook list." }, { status: 400 });

    if (body.action === "add-to-my-day") {
      // The project autosaves shortly after an edit, so a task added a moment ago may only be in the request.
      const sent = body.task && typeof body.task === "object" ? body.task as Record<string, unknown> : null;
      const fallback = sent && sent.id === body.taskId ? Object.fromEntries(["id", "task", "taskName", "status", "dueDate", "priority", "notes", "blockers"].map((key) => [key, typeof sent[key] === "string" ? String(sent[key]).slice(0, 10_000) : ""])) as { id: string; [field: string]: string } : null;
      const task = findProjectTask(project, String(body.taskId || "")) || fallback;
      if (!task || !(task.task || task.taskName)) return NextResponse.json({ error: "That task is no longer in the project." }, { status: 404 });
      if (linkedTaskIds(project.id).has(task.id)) return NextResponse.json({ error: "This task is already in your Notebook." }, { status: 409 });
      const notebookTask = notebookTaskFor(project, task, date, listId);
      addNotebookTask(date, notebookTask);
      return NextResponse.json({ task: notebookTask });
    }

    if (body.action === "create-linked") {
      // Notebook "Add task" with a project chosen: the task goes into the project and onto the Notebook day.
      const name = String(body.name || "").trim().slice(0, 300);
      if (!name) return NextResponse.json({ error: "Enter a task name." }, { status: 400 });
      const dueDate = isValidDate(body.dueDate) ? String(body.dueDate) : "";
      const { project: next, taskId } = addProjectTask(project, { name, dueDate, priority: body.priority === "high" ? "High" : "", notes: String(body.description || "").slice(0, 10_000) });
      saveProject(next);
      const notebookTask = { ...notebookTaskFor(next, findProjectTask(next, taskId)!, date, listId), description: String(body.description || "").slice(0, 10_000), priority: body.priority === "high" ? "high" : null };
      addNotebookTask(date, notebookTask);
      return NextResponse.json({ task: notebookTask, projectTaskId: taskId });
    }

    if (body.action === "send") {
      const kind = body.kind === "task" || body.kind === "update" || body.kind === "note" ? body.kind as SendKind : null;
      const text = String(body.text || "").slice(0, 20_000);
      if (!kind || !text.trim()) return NextResponse.json({ error: "Choose what to send and write something first." }, { status: 400 });
      saveProject(sendToProject(project, kind, text, date));
      return NextResponse.json({ sent: true });
    }

    return NextResponse.json({ error: "Unsupported project link action." }, { status: 400 });
  } catch (error) {
    console.error("[Project links] Save failed:", error);
    return NextResponse.json({ error: "The project could not be updated." }, { status: 500 });
  }
}
