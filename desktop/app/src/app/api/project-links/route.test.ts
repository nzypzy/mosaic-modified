import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBAProject } from "@/features/it-projects/lib/business-analysis";
import type { BAProject } from "@/features/it-projects/types/business-analysis";

const root = mkdtempSync(path.join(tmpdir(), "mosaic-links-"));
const DAY = "2026-12-07";

const request = (url: string, method: string, body?: unknown) => new NextRequest(`http://localhost${url}`, { method, ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) });
type Routes = { links: typeof import("./route"); projects: typeof import("../business-analysis/route"); myDay: typeof import("../my-day/route") };
let routes: Routes;

async function loadProjects(): Promise<BAProject[]> {
  return (await (await routes.projects.GET(request("/api/business-analysis", "GET"))).json()).state.projects;
}
async function saveProjects(projects: BAProject[]) {
  expect((await routes.projects.PUT(request("/api/business-analysis", "PUT", { state: { projects, tableColumnWidths: [] } }))).status).toBe(200);
}
async function notebookTasks(date = DAY) {
  const { getLocalRecord } = await import("@/lib/localFirstDatabase");
  return (getLocalRecord<{ tasks?: Array<Record<string, unknown>> }>("my-day", date)?.data.tasks || []);
}

beforeAll(async () => {
  process.env.MOSAIC_DESKTOP = "1";
  process.env.MOSAIC_DATA_DIR = path.join(root, "data");
  process.env.MOSAIC_INTERNAL_DATA_DIR = path.join(root, "internal");
  routes = { links: await import("./route"), projects: await import("../business-analysis/route"), myDay: await import("../my-day/route") };
  const project = createBAProject("Laptops", "procurement");
  project.generalTasks = [{ id: "TASK-001", task: "Request quotations", owner: "", dueDate: "2026-12-10", status: "To Do", priority: "High", notes: "" }];
  await saveProjects([project]);
});

afterAll(async () => {
  const { closeLocalDatabase } = await import("@/lib/localFirstDatabase");
  closeLocalDatabase();
  rmSync(root, { recursive: true, force: true });
});

describe("Project ↔ Notebook links", () => {
  it("adds a project task to My Day once, and done syncs both ways", async () => {
    const [project] = await loadProjects();
    const add = () => routes.links.POST(request("/api/project-links", "POST", { action: "add-to-my-day", projectId: project.id, taskId: "TASK-001", date: DAY }));
    expect((await add()).status).toBe(200);
    expect((await add()).status).toBe(409);
    const [copy] = await notebookTasks();
    expect(copy).toMatchObject({ name: "Request quotations", projectId: project.id, projectTaskId: "TASK-001", priority: "high", dueDate: "2026-12-10", completed: false });
    expect((await (await routes.links.GET(request(`/api/project-links?projectId=${project.id}`, "GET"))).json()).linked).toEqual(["TASK-001"]);

    // Notebook → project.
    const done = await routes.myDay.POST(request("/api/my-day", "POST", { action: "update", date: DAY, taskId: copy.id, completed: true, status: "complete" }));
    expect(done.status).toBe(200);
    expect((await loadProjects())[0].generalTasks[0].status).toBe("Done");

    // Project → Notebook.
    const [saved] = await loadProjects();
    await saveProjects([{ ...saved, generalTasks: saved.generalTasks.map((task) => ({ ...task, status: "To Do" })) }]);
    expect((await notebookTasks())[0]).toMatchObject({ completed: false, status: "to do" });
  });

  it("creates a Notebook task inside a chosen project", async () => {
    const [project] = await loadProjects();
    const response = await routes.links.POST(request("/api/project-links", "POST", { action: "create-linked", projectId: project.id, date: DAY, name: "Prepare comparison", description: "3 vendors", dueDate: "2026-12-12", priority: "high", listId: "my-tasks" }));
    expect(response.status).toBe(200);
    expect((await loadProjects())[0].generalTasks[1]).toMatchObject({ id: "TASK-002", task: "Prepare comparison", dueDate: "2026-12-12", priority: "High", notes: "3 vendors" });
    expect((await notebookTasks()).at(-1)).toMatchObject({ name: "Prepare comparison", projectTaskId: "TASK-002", description: "3 vendors" });
  });

  it("sends a note to a project as an update, a task or a note", async () => {
    const [project] = await loadProjects();
    const send = (kind: string, text: string) => routes.links.POST(request("/api/project-links", "POST", { action: "send", projectId: project.id, kind, text, date: DAY }));
    expect((await send("update", "Vendor B sent its quote")).status).toBe(200);
    expect((await send("task", "Call Vendor C\nAsk about warranty")).status).toBe(200);
    expect((await send("note", "Decided: 3 quotes minimum")).status).toBe(200);
    expect((await send("other", "x")).status).toBe(400);
    const [saved] = await loadProjects();
    expect(saved.updates[0]).toMatchObject({ date: DAY, done: "Vendor B sent its quote" });
    expect(saved.generalTasks.at(-1)).toMatchObject({ task: "Call Vendor C", notes: "Call Vendor C\nAsk about warranty" });
    expect(saved.discoveryNotes).toContain(`${DAY} (from Notebook)\nDecided: 3 quotes minimum`);
  });

  it("refuses unknown projects and bad days", async () => {
    expect((await routes.links.POST(request("/api/project-links", "POST", { action: "send", projectId: "nope", kind: "note", text: "x", date: DAY }))).status).toBe(404);
    expect((await routes.links.POST(request("/api/project-links", "POST", { action: "send", projectId: "nope", kind: "note", text: "x", date: "soon" }))).status).toBe(400);
  });
});
