// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SendToProject } from "./SendToProject";

const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("SendToProject", () => {
  it("sends the note text to the chosen project as the chosen kind", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return reply({ projects: [{ id: "p1", name: "Laptops", template: "procurement", tasks: [] }, { id: "p2", name: "Policy", template: "governance", tasks: [] }] });
      return reply({ sent: true });
    });
    vi.stubGlobal("fetch", fetchMock);
    const onSent = vi.fn();
    render(<SendToProject text="Vendor B sent its quote" date="2026-12-07" onClose={() => {}} onSent={onSent} />);
    fireEvent.change(await screen.findByLabelText("Project"), { target: { value: "p2" } });
    fireEvent.click(screen.getByLabelText("Task"));
    fireEvent.click(screen.getByRole("button", { name: /Send/ }));
    await waitFor(() => expect(onSent).toHaveBeenCalledWith("Policy"));
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ action: "send", projectId: "p2", kind: "task", text: "Vendor B sent its quote", date: "2026-12-07" });
  });

  it("explains when there are no projects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ projects: [] })));
    render(<SendToProject text="x" date="2026-12-07" onClose={() => {}} onSent={() => {}} />);
    expect(await screen.findByText(/No IT projects yet/)).toBeTruthy();
  });
});
