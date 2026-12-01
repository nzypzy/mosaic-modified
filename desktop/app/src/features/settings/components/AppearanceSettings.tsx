"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, FolderOpen, Monitor, Moon, Palette, Sun, Upload } from "lucide-react";
import { setCustomTheme, themeBridge, useTheme, type LocalTheme, type ThemePreference } from "@/lib/theme";
import { buildThemeFile, readCurrentColours } from "@/lib/themeFile";

const OPTIONS: Array<{ value: ThemePreference; label: string; description: string; icon: typeof Sun }> = [
  { value: "light", label: "Light", description: "Bright background", icon: Sun },
  { value: "dark", label: "Dark", description: "Mosaic's original look", icon: Moon },
  { value: "system", label: "Follow Windows", description: "Matches your Windows setting", icon: Monitor },
];

function Option({ selected, label, description, icon: Icon, onSelect }: { selected: boolean; label: string; description: string; icon: typeof Sun; onSelect: () => void }) {
  return <button type="button" role="radio" aria-checked={selected} onClick={onSelect}
    className={`flex items-start gap-3 border px-3 py-3 text-left ${selected ? "border-vscode-accent bg-vscode-selection/40" : "border-vscode-border hover:bg-vscode-hover"}`}>
    <Icon size={16} className={`mt-0.5 shrink-0 ${selected ? "text-vscode-accent" : "text-vscode-muted"}`} />
    <span className="min-w-0">
      <span className="block text-xs font-semibold">{label}</span>
      <span className="mt-0.5 block text-[11px] text-vscode-muted">{description}</span>
    </span>
  </button>;
}

// Shown under "Theme file format".
const THEME_FORMAT_EXAMPLE = buildThemeFile("My Theme", "dark", {
  editor: "#0e1a1c", sidebar: "#0a1517", panel: "#0c181a", border: "#1d3b3f",
  text: "#dcf5f2", muted: "#8fbcb6", accent: "#13958b", selection: "#5c1f40", status: "#0b4d48",
});

export function AppearanceSettings() {
  const { preference, resolved, setPreference } = useTheme();
  const [localThemes, setLocalThemes] = useState<LocalTheme[]>([]);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const bridge = themeBridge();

  const reloadThemes = useCallback(async () => {
    const themes = await themeBridge()?.listLocalThemes?.();
    if (themes) setLocalThemes(themes);
  }, []);

  const importTheme = async () => {
    setNotice(null);
    try {
      const theme = await bridge?.importLocalTheme?.();
      if (!theme) return;
      await reloadThemes();
      setCustomTheme(theme);
      setNotice({ kind: "ok", text: `Imported "${theme.name}" and switched to it. It is saved on this PC only.` });
    } catch (reason) {
      setNotice({ kind: "error", text: reason instanceof Error ? reason.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "The theme could not be imported." });
    }
  };

  const exportTheme = async () => {
    setNotice(null);
    const current = preference.startsWith("custom:") ? localThemes.find((theme) => `custom:${theme.id}` === preference) : undefined;
    const file = current ? { id: current.id, css: current.css } : { id: "my-theme", css: buildThemeFile("My Theme", resolved, readCurrentColours()) };
    try {
      if (await bridge?.exportLocalTheme?.(file)) setNotice({ kind: "ok", text: current ? `Exported "${current.name}".` : "Exported the current colours as a theme file. Edit it, then import it." });
    } catch (reason) {
      setNotice({ kind: "error", text: reason instanceof Error ? reason.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "The theme could not be exported." });
    }
  };

  useEffect(() => {
    let active = true;
    void themeBridge()?.listLocalThemes?.().then((themes) => { if (active) setLocalThemes(themes); }).catch(() => {});
    return () => { active = false; };
  }, []);

  return <section className="border border-vscode-border bg-vscode-panel p-5">
    <h2 className="text-sm font-semibold">Appearance</h2>
    <p className="mt-1 text-xs text-vscode-muted">Choose how Mosaic looks. You can also switch between light and dark from the icon in the status bar at the bottom.</p>
    <div role="radiogroup" aria-label="Theme" className="mt-4 grid gap-2 sm:grid-cols-3">
      {OPTIONS.map((option) => <Option key={option.value} selected={preference === option.value} label={option.label} description={option.description} icon={option.icon} onSelect={() => setPreference(option.value)} />)}
      {localThemes.map((theme) => <Option key={theme.id} selected={preference === `custom:${theme.id}`} label={theme.name} description={`Local theme · ${theme.base} base`} icon={Palette} onSelect={() => setCustomTheme(theme)} />)}
    </div>
    {preference === "system" && <p className="mt-2 text-[11px] text-vscode-muted">Windows is currently set to {resolved} mode.</p>}
    {bridge?.openLocalThemesFolder && <button type="button" onClick={() => void bridge.openLocalThemesFolder?.()} className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-vscode-muted hover:text-vscode-text">
      <FolderOpen size={13} /> Open local themes folder
    </button>}

    {/* Import / export your own design. Imported themes are saved in the local themes folder only. */}
    <div className="mt-5 border border-vscode-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold">Your own design</h3>
          <p className="mt-1 max-w-xl text-[11px] text-vscode-muted">Export the current theme, change its colours in any text editor, and import it as your own theme.</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-vscode-muted">
            <li>Imported themes are saved on this PC only: never uploaded, synced or added to the code.</li>
            <li>Any theme can be exported as a file, to back it up or to share it.</li>
            <li>Theme files can only set colours (no images, links or fonts).</li>
          </ul>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={!bridge?.exportLocalTheme} onClick={() => void exportTheme()} className="inline-flex items-center gap-1.5 border border-vscode-border px-2.5 py-1.5 text-[11px] hover:bg-vscode-hover disabled:opacity-50"><Download size={13} /> Export current theme</button>
          <button type="button" disabled={!bridge?.importLocalTheme} onClick={() => void importTheme()} className="inline-flex items-center gap-1.5 border border-vscode-border px-2.5 py-1.5 text-[11px] hover:bg-vscode-hover disabled:opacity-50"><Upload size={13} /> Import theme…</button>
        </div>
      </div>
      {notice && <p role={notice.kind === "error" ? "alert" : "status"} className={`mt-3 text-[11px] ${notice.kind === "error" ? "text-red-400" : "text-green-500"}`}>{notice.text}</p>}
      <details className="mt-3">
        <summary className="cursor-pointer text-[11px] text-vscode-muted hover:text-vscode-text">Theme file format</summary>
        <pre className="mt-2 overflow-x-auto border border-vscode-border bg-vscode-editor p-3 font-mono text-[11px] leading-5 text-vscode-text">{THEME_FORMAT_EXAMPLE}</pre>
      </details>
    </div>
  </section>;
}
