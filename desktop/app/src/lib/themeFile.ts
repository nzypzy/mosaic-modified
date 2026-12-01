// Builds Mosaic theme files (.css) for Settings → Appearance → Export.

/** The colours a theme file can set, with a short note for people editing the file. */
export const THEME_TOKENS: Array<{ name: string; note: string }> = [
  { name: "editor", note: "page background" },
  { name: "sidebar", note: "sidebar" },
  { name: "activity", note: "far-left icon bar" },
  { name: "panel", note: "panels and cards" },
  { name: "raised", note: "raised boxes" },
  { name: "border", note: "borders" },
  { name: "text", note: "main text" },
  { name: "muted", note: "secondary text" },
  { name: "icon", note: "icons" },
  { name: "accent", note: "buttons, links" },
  { name: "selection", note: "selected items" },
  { name: "hover", note: "hover" },
  { name: "status", note: "status bar" },
  { name: "command", note: "search bar" },
];

export function themeFileId(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "my-theme";
}

/** A complete, editable theme file with the given colours (missing ones are left out). */
export function buildThemeFile(name: string, base: "light" | "dark", colours: Record<string, string>) {
  const id = themeFileId(name);
  const lines = THEME_TOKENS
    .filter((token) => colours[token.name])
    .map((token) => `  --color-vscode-${token.name}: ${colours[token.name]};`.padEnd(44) + `/* ${token.note} */`);
  return `/* Mosaic theme: name=${name}; base=${base} */
/* Change the colours below, save, then import this file in Mosaic (Settings → Appearance → Import theme).
   Keep base=dark for dark backgrounds or base=light for light ones. Only colours are allowed. */
:root[data-custom-theme="${id}"] {
${lines.join("\n")}
}
`;
}

/** Reads the colours currently on screen (works for Light, Dark and local themes). */
export function readCurrentColours(): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  const colours: Record<string, string> = {};
  for (const token of THEME_TOKENS) {
    const value = style.getPropertyValue(`--color-vscode-${token.name}`).trim();
    if (value) colours[token.name] = value;
  }
  return colours;
}
