// Local colour themes: <userData>/themes/<id>.css. They stay on this PC and are never part of the repository.
// First line: /* Mosaic theme: name=My Theme; base=dark|light */

const MAX_THEME_BYTES = 200_000;
const MAX_THEMES = 20;
const THEME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const HEADER = /\/\*\s*Mosaic theme:([^*]*)\*\//i;

// Theme files may only set colours. Anything that loads files, runs code or reaches the network is refused.
const BLOCKED = [
  { pattern: /@import/i, reason: "@import" },
  { pattern: /url\s*\(/i, reason: "url(...)" },
  { pattern: /expression\s*\(/i, reason: "expression(...)" },
  { pattern: /javascript:/i, reason: "javascript:" },
  { pattern: /behavior\s*:/i, reason: "behavior" },
  { pattern: /-moz-binding/i, reason: "-moz-binding" },
  { pattern: /<\//, reason: "HTML tags" },
];

function themeIdFrom(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
}

/** Reads a theme file's header. Returns null when the file cannot be used. */
function parseThemeFile(fileName, css) {
  const id = themeIdFrom(String(fileName).replace(/\.css$/i, ""));
  if (!THEME_ID.test(id) || typeof css !== "string" || Buffer.byteLength(css, "utf8") > MAX_THEME_BYTES) return null;
  const header = HEADER.exec(css)?.[1] || "";
  const name = /name\s*=\s*([^;]+)/i.exec(header)?.[1]?.trim().slice(0, 60) || id;
  const base = /base\s*=\s*light/i.test(header) ? "light" : "dark";
  return { id, name, base, css };
}

/**
 * Checks an imported theme file and prepares it for the themes folder: a clean header, and every
 * `data-custom-theme` selector pointed at the new theme id so the colours apply when it is selected.
 */
function prepareImportedTheme(css, fileName) {
  if (typeof css !== "string" || !css.trim()) throw new Error("The theme file is empty.");
  if (Buffer.byteLength(css, "utf8") > MAX_THEME_BYTES) throw new Error("The theme file is too large (200 KB maximum).");
  const blocked = BLOCKED.find((rule) => rule.pattern.test(css));
  if (blocked) throw new Error(`The theme file contains ${blocked.reason}, which is not allowed. Theme files can only set colours.`);
  if (!/--color-vscode-[a-z-]+\s*:/i.test(css)) throw new Error("The theme file does not set any Mosaic colours (--color-vscode-…). Start from an exported theme.");
  const header = HEADER.exec(css)?.[1] || "";
  const fallbackName = String(fileName || "").replace(/\.css$/i, "").trim();
  const name = (/name\s*=\s*([^;]+)/i.exec(header)?.[1]?.trim() || fallbackName || "My Theme").replace(/[*/;\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const base = /base\s*=\s*light/i.test(header) ? "light" : "dark";
  const id = themeIdFrom(name);
  if (!THEME_ID.test(id)) throw new Error("Give the theme a name with letters or numbers (in the first line: name=...).");
  const body = css.replace(HEADER, "").replace(/data-custom-theme\s*=\s*(["'])[^"']*\1/gi, `data-custom-theme="${id}"`).replace(/data-custom-theme\s*=\s*[a-z0-9-]+/gi, `data-custom-theme="${id}"`).trim();
  return { id, name, base, css: `/* Mosaic theme: name=${name}; base=${base} */\n${body}\n` };
}

module.exports = { MAX_THEME_BYTES, MAX_THEMES, THEME_ID, themeIdFrom, parseThemeFile, prepareImportedTheme };
