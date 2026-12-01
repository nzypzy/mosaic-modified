// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ClaudeConnectionSettings, claudeState } from "./ClaudeConnectionSettings";

afterEach(() => { cleanup(); delete (window as { mosaicDesktop?: unknown }).mosaicDesktop; });

describe("claudeState", () => {
  it("maps the Claude Code status to a card state", () => {
    expect(claudeState(null)).toBe("checking");
    expect(claudeState({ available: false, installed: false, connected: false })).toBe("not-installed");
    expect(claudeState({ available: false, installed: true, connected: false, error: "x" })).toBe("error");
    expect(claudeState({ available: true, installed: true, connected: false })).toBe("signed-out");
    expect(claudeState({ available: true, connected: true, accountType: "claude.ai", planType: "pro" })).toBe("connected");
    expect(claudeState({ available: true, connected: true, accountType: "console" })).toBe("api");
  });
});

describe("ClaudeConnectionSettings", () => {
  it("shows the connected account and plan", async () => {
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { getCodexStatus: vi.fn().mockResolvedValue({ available: true, connected: true, email: "alex@example.com", accountType: "claude.ai", planType: "pro" }), openClaudeTerminal: vi.fn() };
    render(<ClaudeConnectionSettings />);
    expect(await screen.findByText("Connected as alex@example.com")).toBeTruthy();
    expect(screen.getByText(/Claude Pro/)).toBeTruthy();
  });

  it("offers install when Claude Code is missing", async () => {
    const openClaudeTerminal = vi.fn().mockResolvedValue(true);
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { getCodexStatus: vi.fn().mockResolvedValue({ available: false, installed: false, connected: false }), openClaudeTerminal };
    render(<ClaudeConnectionSettings />);
    fireEvent.click(await screen.findByRole("button", { name: /Install Claude Code/ }));
    await waitFor(() => expect(openClaudeTerminal).toHaveBeenCalledWith("install"));
    expect(await screen.findByText(/Installing in the other window/)).toBeTruthy();
  });

  it("offers sign-in and re-checks when the user comes back", async () => {
    const getCodexStatus = vi.fn()
      .mockResolvedValueOnce({ available: true, installed: true, connected: false })
      .mockResolvedValue({ available: true, connected: true, email: "alex@example.com", accountType: "claude.ai", planType: "pro" });
    const openClaudeTerminal = vi.fn().mockResolvedValue(true);
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { getCodexStatus, openClaudeTerminal };
    render(<ClaudeConnectionSettings />);
    fireEvent.click(await screen.findByRole("button", { name: /Sign in with Claude/ }));
    await screen.findByText(/Waiting for you to sign in/);
    fireEvent.focus(window);
    expect(await screen.findByText("Connected as alex@example.com")).toBeTruthy();
  });

  it("disconnects the account after confirming", async () => {
    const getCodexStatus = vi.fn()
      .mockResolvedValueOnce({ available: true, connected: true, email: "alex@example.com", accountType: "claude.ai", planType: "pro" })
      .mockResolvedValue({ available: true, installed: true, connected: false });
    const signOutClaude = vi.fn().mockResolvedValue(true);
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { getCodexStatus, signOutClaude, openClaudeTerminal: vi.fn() };
    render(<ClaudeConnectionSettings />);
    fireEvent.click(await screen.findByRole("button", { name: /Disconnect account/ }));
    expect(signOutClaude).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^Disconnect$/ }));
    await waitFor(() => expect(signOutClaude).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/installed, but not signed in/)).toBeTruthy();
  });
});
