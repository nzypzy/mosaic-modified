const assert = require("node:assert/strict");
const test = require("node:test");
const { parseThemeFile, prepareImportedTheme, themeIdFrom } = require("../src/local-themes.cjs");

const SAMPLE = `/* Mosaic theme: name=Ocean Blue; base=light */
:root[data-custom-theme="my-theme"] {
  --color-vscode-editor: #f0f8ff;
  --color-vscode-accent: #0077b6;
}`;

test("theme ids are safe file names", () => {
  assert.equal(themeIdFrom("Ocean Blue!"), "ocean-blue");
  assert.equal(themeIdFrom("  --My__Theme--  "), "my-theme");
  assert.equal(themeIdFrom("***"), "");
});

test("parseThemeFile reads the header", () => {
  assert.deepEqual(parseThemeFile("ocean.css", SAMPLE), { id: "ocean", name: "Ocean Blue", base: "light", css: SAMPLE });
  assert.equal(parseThemeFile("ocean.css", "x".repeat(200_001)), null);
  assert.equal(parseThemeFile("!!!.css", SAMPLE), null);
  assert.equal(parseThemeFile("plain.css", ":root{}").name, "plain");
  assert.equal(parseThemeFile("plain.css", ":root{}").base, "dark");
});

test("an imported theme gets a clean header and its selectors point at the new id", () => {
  const theme = prepareImportedTheme(SAMPLE, "anything.css");
  assert.equal(theme.id, "ocean-blue");
  assert.equal(theme.name, "Ocean Blue");
  assert.equal(theme.base, "light");
  assert.match(theme.css, /^\/\* Mosaic theme: name=Ocean Blue; base=light \*\/\n/);
  assert.match(theme.css, /:root\[data-custom-theme="ocean-blue"\]/);
  assert.doesNotMatch(theme.css, /my-theme/);
});

test("an imported theme without a header is named after its file", () => {
  const theme = prepareImportedTheme(":root[data-custom-theme=old] { --color-vscode-text: #fff; }", "Sunset Theme.css");
  assert.equal(theme.id, "sunset-theme");
  assert.equal(theme.base, "dark");
  assert.match(theme.css, /data-custom-theme="sunset-theme"/);
});

test("theme files that load files, run code or set no colours are refused", () => {
  const colours = ":root { --color-vscode-text: #fff; }";
  for (const bad of [
    `@import "https://example.com/x.css"; ${colours}`,
    `${colours} body { background: url(https://example.com/a.png); }`,
    `${colours} body { width: expression(alert(1)); }`,
    `${colours} a { color: javascript:alert(1); }`,
    `${colours} </style><script>`,
  ]) {
    assert.throws(() => prepareImportedTheme(bad, "bad.css"), /not allowed/);
  }
  assert.throws(() => prepareImportedTheme(":root { color: red; }", "bad.css"), /does not set any Mosaic colours/);
  assert.throws(() => prepareImportedTheme("   ", "bad.css"), /empty/);
  assert.throws(() => prepareImportedTheme(`/* Mosaic theme: name=***; */ ${colours}`, "!!!.css"), /name/);
});
