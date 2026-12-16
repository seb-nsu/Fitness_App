import { describe, expect, it } from "vitest";
import { defaultLocations } from "@fitcore/shared/profile";
import { EMPTY_PREFERENCES, loadLocations, loadPreferences, saveLocations, savePreferences, withPreference } from "../src/profile.ts";
import { MemoryFolder } from "./memoryFolder.ts";

describe("Orte und Vorlieben im Datenordner", () => {
  it("fehlende Dateien sind „missing“, gespeicherte werden wieder gelesen", async () => {
    const folder = new MemoryFolder();
    expect(await loadLocations(folder)).toEqual({ state: "missing" });
    expect(await loadPreferences(folder)).toEqual({ state: "missing" });
    await saveLocations(folder, defaultLocations());
    expect(await loadLocations(folder)).toEqual({ state: "ok", data: defaultLocations() });
  });

  it("kaputte oder fremde Dateien werden gemeldet, nicht übernommen", async () => {
    const folder = new MemoryFolder();
    folder.files.set("orte.json", "{");
    expect((await loadLocations(folder)).state).toBe("invalid");
    folder.files.set("orte.json", JSON.stringify({ v: 1, locations: [] }));
    expect((await loadLocations(folder)).state).toBe("invalid");
    folder.files.set("vorlieben.json", "x".repeat(600 * 1024));
    expect((await loadPreferences(folder)).state).toBe("invalid");
  });

  it("speichert nur Abweichungen und sortiert", async () => {
    let prefs = withPreference(EMPTY_PREFERENCES, "push-up", { preference: "favorite" });
    prefs = withPreference(prefs, "burpee", { mastered: true });
    prefs = withPreference(prefs, "dead-bug", { preference: "normal" });
    expect(prefs.exercises).toEqual({ burpee: { mastered: true }, "push-up": { preference: "favorite" } });
    expect(Object.keys(prefs.exercises)).toEqual(["burpee", "push-up"]);
    prefs = withPreference(prefs, "burpee", { mastered: false });
    expect(prefs.exercises).toEqual({ "push-up": { preference: "favorite" } });
    const folder = new MemoryFolder();
    await savePreferences(folder, prefs);
    expect(await loadPreferences(folder)).toEqual({ state: "ok", data: prefs });
  });

  it("schreibt nie ungültige Orte", async () => {
    const folder = new MemoryFolder();
    await expect(saveLocations(folder, { v: 1, locations: [] })).rejects.toThrow();
    expect(folder.files.has("orte.json")).toBe(false);
  });
});
