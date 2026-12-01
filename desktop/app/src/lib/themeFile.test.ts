import { describe, expect, it } from "vitest";
import { buildThemeFile, themeFileId } from "./themeFile";

describe("theme files", () => {
  it("makes a safe id from a name", () => {
    expect(themeFileId("My Ocean Theme!")).toBe("my-ocean-theme");
    expect(themeFileId("***")).toBe("my-theme");
  });

  it("builds an editable file with a header, the selector and the colours", () => {
    const css = buildThemeFile("Ocean", "light", { editor: "#ffffff", accent: "#0077b6" });
    expect(css.startsWith("/* Mosaic theme: name=Ocean; base=light */")).toBe(true);
    expect(css).toContain(':root[data-custom-theme="ocean"] {');
    expect(css).toContain("--color-vscode-editor: #ffffff;");
    expect(css).toContain("--color-vscode-accent: #0077b6;");
    expect(css).not.toContain("--color-vscode-sidebar");
    expect(css).not.toMatch(/url\(|@import/);
  });
});
