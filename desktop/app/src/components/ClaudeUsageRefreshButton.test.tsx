// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClaudeUsageRefreshButton } from "./ClaudeUsageRefreshButton";

afterEach(() => { cleanup(); delete (window as { mosaicDesktop?: unknown }).mosaicDesktop; });

describe("ClaudeUsageRefreshButton", () => {
  it("asks the desktop app for a fresh reading", async () => {
    let finish: (value: null) => void = () => {};
    const refreshClaudeUsage = vi.fn(() => new Promise<null>((resolve) => { finish = resolve; }));
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { refreshClaudeUsage };
    render(<ClaudeUsageRefreshButton />);
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect(refreshClaudeUsage).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Refreshing/ }).hasAttribute("disabled")).toBe(true);
    finish(null);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Refresh$/ }).hasAttribute("disabled")).toBe(false));
  });

  it("explains when it can't refresh", async () => {
    render(<ClaudeUsageRefreshButton />);
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("desktop app only");
  });
});
