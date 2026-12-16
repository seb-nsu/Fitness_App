import { describe, expect, it } from "vitest";
import { loadPackages } from "../src/packages.ts";
import { savePackage } from "../src/data.ts";
import { MemoryFolder } from "./memoryFolder.ts";
import { examplePackage } from "./fixtures.ts";

describe("Pakete für die Statistik", () => {
  it("liest gespeicherte Pakete, überspringt fehlende und kaputte", async () => {
    const folder = new MemoryFolder();
    await savePackage(folder, examplePackage);
    const map = await loadPackages(folder, [examplePackage.id, "00000000-0000-4000-8000-000000000000", "../x"]);
    expect([...map.keys()]).toEqual([examplePackage.id]);
    folder.folders.get("pakete")!.files.set(`${examplePackage.id}.json`, "{");
    expect((await loadPackages(folder, [examplePackage.id])).size).toBe(0);
  });
});
