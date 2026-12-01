// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ClaudeUsageIndicator } from "./ClaudeUsageIndicator";

afterEach(() => { cleanup(); delete (window as { mosaicDesktop?: unknown }).mosaicDesktop; });

describe("ClaudeUsageIndicator", () => {
  it("shows plain Claude until a reading exists, then the live figures", async () => {
    let push: (value: unknown) => void = () => {};
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { getClaudeUsage: async () => null, onClaudeUsage: (listener: typeof push) => { push = listener; return () => {}; } };
    render(<ClaudeUsageIndicator />);
    expect(screen.getByText("Claude")).toBeTruthy();
    const resetsAt = Date.now() + 3_600_000;
    act(() => push({ status: "allowed", limitType: "five_hour", fiveHour: { utilization: 0.91, resetsAt }, sevenDay: { utilization: 0.2, resetsAt: resetsAt + 86_400_000 }, observedAt: Date.now() }));
    const label = screen.getByLabelText("Claude usage: 5h 91% · week 20%");
    expect(label.getAttribute("title")).toContain("5-hour limit: 91% used");
    expect(label.querySelector(".bg-red-500")).toBeTruthy();
  });
});
