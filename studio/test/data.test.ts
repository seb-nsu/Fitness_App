import { describe, expect, it } from "vitest";
import { DATA_MARKER_FILE } from "@fitcore/shared";
import { checkPackageText, countPackages, initDataFolder, inspectDataFolder, loadHistory, savePackage } from "../src/data.ts";
import { MemoryFolder } from "./memoryFolder.ts";
import { examplePackage } from "./fixtures.ts";

describe("data folder", () => {
  it("recognises empty, foreign and ready folders", async () => {
    const folder = new MemoryFolder();
    expect(await inspectDataFolder(folder)).toBe("empty");
    folder.files.set(".gitignore", "");
    await folder.folder(".git", true);
    expect(await inspectDataFolder(folder)).toBe("empty");
    folder.files.set("urlaub.docx", "x");
    expect(await inspectDataFolder(folder)).toBe("foreign");
    await initDataFolder(folder, new Date("2026-12-16T09:00:00Z"));
    expect(await inspectDataFolder(folder)).toBe("ready");
    expect(JSON.parse(folder.files.get(DATA_MARKER_FILE)!)).toEqual({
      v: 1,
      app: "fitcore-studio",
      created: "2026-12-16T09:00:00.000Z",
    });
    expect(await folder.listFolders()).toEqual([".git", "historie", "pakete"]);
  });

  it("flags a broken or newer marker", async () => {
    const folder = new MemoryFolder();
    folder.files.set(DATA_MARKER_FILE, JSON.stringify({ v: 2, app: "fitcore-studio", created: "2026-12-16T09:00:00Z" }));
    expect(await inspectDataFolder(folder)).toBe("invalid-marker");
    folder.files.set(DATA_MARKER_FILE, "{");
    expect(await inspectDataFolder(folder)).toBe("invalid-marker");
  });

  it("stores a package once", async () => {
    const folder = new MemoryFolder();
    expect(await savePackage(folder, examplePackage)).toBe("saved");
    expect(await savePackage(folder, examplePackage)).toBe("exists");
    expect(await countPackages(folder)).toBe(1);
    expect(folder.at("pakete")!.files.has(`${examplePackage.id}.json`)).toBe(true);
  });

  it("checks package files", () => {
    expect(checkPackageText(JSON.stringify(examplePackage))).toEqual({ ok: true, pkg: examplePackage });
    expect(checkPackageText("[]")).toMatchObject({ ok: false });
    expect(checkPackageText(JSON.stringify({ ...examplePackage, w: examplePackage.w.slice(0, 2) }))).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/^Kein FITCORE-Paket \(w:/),
    });
  });

  it("lists broken history files instead of failing", async () => {
    const folder = new MemoryFolder();
    const year = (await (await folder.folder("historie", true))!.folder("2026", true))!;
    year.files.set("kaputt.json", "{");
    year.files.set("falsch.json", "{}");
    (await folder.at("historie")!.folder("notizen", true))!.files.set("x.json", "{");
    const history = await loadHistory(folder);
    expect(history.entries).toEqual([]);
    expect(history.problems.map((p) => p.file).sort()).toEqual(["historie/2026/falsch.json", "historie/2026/kaputt.json"]);
  });
});
