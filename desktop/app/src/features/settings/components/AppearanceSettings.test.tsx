// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppearanceSettings } from "./AppearanceSettings";

const ocean = { id: "ocean", name: "Ocean", base: "dark" as const, css: ':root[data-custom-theme="ocean"] { --color-vscode-editor: #001122; }' };

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  window.localStorage.clear();
});
afterEach(() => { cleanup(); delete (window as { mosaicDesktop?: unknown }).mosaicDesktop; });

describe("AppearanceSettings import / export", () => {
  it("imports a theme, lists it and switches to it", async () => {
    const listLocalThemes = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([ocean]);
    const importLocalTheme = vi.fn().mockResolvedValue(ocean);
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { listLocalThemes, importLocalTheme, exportLocalTheme: vi.fn(), setNativeTheme: vi.fn().mockResolvedValue(true) };
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole("button", { name: /Import theme/ }));
    expect(await screen.findByText(/Imported "Ocean" and switched to it/)).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Ocean/ }).getAttribute("aria-checked")).toBe("true");
    expect(document.documentElement.dataset.customTheme).toBe("ocean");
  });

  it("shows why an import was refused", async () => {
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = {
      listLocalThemes: vi.fn().mockResolvedValue([]),
      importLocalTheme: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'mosaic:import-local-theme': Error: The theme file contains url(...), which is not allowed.")),
      exportLocalTheme: vi.fn(),
    };
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole("button", { name: /Import theme/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("The theme file contains url(...), which is not allowed.");
  });

  it("exports the current colours as an editable theme file", async () => {
    const exportLocalTheme = vi.fn().mockResolvedValue(true);
    (window as { mosaicDesktop?: unknown }).mosaicDesktop = { listLocalThemes: vi.fn().mockResolvedValue([]), importLocalTheme: vi.fn(), exportLocalTheme };
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole("button", { name: /Export current theme/ }));
    await waitFor(() => expect(exportLocalTheme).toHaveBeenCalledTimes(1));
    const file = exportLocalTheme.mock.calls[0][0];
    expect(file.id).toBe("my-theme");
    expect(file.css).toMatch(/^\/\* Mosaic theme: name=My Theme; base=dark \*\//);
    expect(await screen.findByText(/Exported the current colours/)).toBeTruthy();
  });
});
