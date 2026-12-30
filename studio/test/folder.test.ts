import { describe, expect, it } from "vitest";
import { loadHistory } from "../src/data.ts";
import { HandleFolder } from "../src/folder.ts";
import { makeResult } from "./fixtures.ts";

type Entry = { kind: "file"; name: string; getFile: () => Promise<File> } | (Dir & { kind: "directory" });
interface Dir {
  name: string;
  values: () => AsyncGenerator<Entry>;
  getDirectoryHandle: (name: string) => Promise<Entry>;
  getFileHandle: (name: string) => Promise<Entry>;
}

/** Just enough of a directory handle to read from. */
function dir(name: string, entries: Entry[]): Dir & { kind: "directory" } {
  const find = async (n: string) => {
    const entry = entries.find((e) => e.name === n);
    if (!entry) throw new DOMException(n, "NotFoundError");
    return entry;
  };
  return {
    kind: "directory",
    name,
    async *values() {
      yield* entries;
    },
    getDirectoryHandle: find,
    getFileHandle: find,
  };
}
const file = (name: string, text: string): Entry => ({ kind: "file", name, getFile: async () => new File([text], name) });
const locked = (name: string): Entry => ({
  kind: "file",
  name,
  getFile: async () => {
    throw new DOMException("gesperrt", "NotReadableError");
  },
});

describe("Ordner auf der Platte", () => {
  it("eine nicht lesbare Datei verdeckt die übrigen Trainings nicht", async () => {
    const entry = { v: 1, importedAt: "2026-12-16T09:00:00Z", sourceFile: "x.json", result: makeResult() };
    const root = dir("daten", [dir("historie", [dir("2026", [file("gut.json", JSON.stringify(entry)), file("kaputt.json", "{"), locked("zu.json")])])]);
    const history = await loadHistory(new HandleFolder(root as unknown as FileSystemDirectoryHandle));
    expect(history.entries).toHaveLength(1);
    expect(history.problems).toEqual([
      { file: "historie/2026/kaputt.json", reason: "Die Datei ist beschädigt (kein gültiges JSON)." },
      { file: "historie/2026/zu.json", reason: expect.stringContaining("ließ sich nicht öffnen") },
    ]);
  });
});
