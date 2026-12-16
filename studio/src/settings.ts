import { MAX_SETTINGS_FILE_BYTES, SETTINGS_FILE, accents, settingsFileSchema, type DesignSettings, type SettingsFile } from "@fitcore/shared/settings";
import type { Folder } from "./folder.ts";
import { loadJson, type FileLoad } from "./profile.ts";

// einstellungen.json in the data folder: generator settings, design and player address.

export function loadSettings(folder: Folder): Promise<FileLoad<SettingsFile>> {
  return loadJson(folder, SETTINGS_FILE, MAX_SETTINGS_FILE_BYTES, (v) => settingsFileSchema.safeParse(v));
}

export async function saveSettings(folder: Folder, file: SettingsFile): Promise<void> {
  await folder.writeText(SETTINGS_FILE, `${JSON.stringify(settingsFileSchema.parse(file), null, 2)}\n`);
}

const LIGHT = { "--bg": "#f4f5f7", "--card": "#ffffff", "--line": "#d9dde2", "--text": "#15181b", "--muted": "#5d6670" };
const DARK = { "--bg": "#101214", "--card": "#1b1e22", "--line": "#2b3036", "--text": "#f2f4f5", "--muted": "#9aa3ab" };

/** Applies theme and accent colour to the page (CSS variables in styles.css). */
export function applyDesign(design: DesignSettings, root: HTMLElement = document.documentElement): void {
  const vars = design.theme === "light" ? LIGHT : DARK;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.setProperty("--accent", accents[design.accent]);
  root.style.colorScheme = design.theme;
}
