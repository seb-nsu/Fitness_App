import { describe, expect, it } from "vitest";
import { MAX_RESULT_FILE_BYTES, historyEntrySchema, resultFileName } from "@fitcore/shared";
import { DONE_DIR, REJECTED_DIR, checkResultText, importResults } from "../src/importer.ts";
import { initDataFolder, loadHistory } from "../src/data.ts";
import { MemoryFolder } from "./memoryFolder.ts";
import { examplePackage, makeResult } from "./fixtures.ts";

const NOW = new Date("2026-12-16T09:00:00Z");
const now = () => NOW;

async function setup() {
  const inbox = new MemoryFolder("FITCORE-Eingang");
  const data = new MemoryFolder("fitcore-daten");
  await initDataFolder(data, NOW);
  return { inbox, data };
}

async function withPackage(data: MemoryFolder) {
  (await data.folder("pakete", true))!.files.set(`${examplePackage.id}.json`, JSON.stringify(examplePackage));
}

describe("importResults", () => {
  it("imports a result into historie/<year>/<id>.json and moves the file to erledigt/", async () => {
    const { inbox, data } = await setup();
    await withPackage(data);
    const result = makeResult();
    const file = resultFileName(result);
    inbox.files.set(file, JSON.stringify(result));

    const report = await importResults(inbox, data, now);

    expect(report).toMatchObject({ imported: 1, duplicates: 0, rejected: 0, failed: 0 });
    const stored = data.at("historie/2026")!.files.get(`${result.id}.json`)!;
    const entry = historyEntrySchema.parse(JSON.parse(stored));
    expect(entry).toEqual({
      v: 1,
      importedAt: NOW.toISOString(),
      sourceFile: file,
      workout: { name: "Row & Swing", kind: "metcon", loc: "Arbeit" },
      result,
    });
    expect(inbox.files.size).toBe(0);
    expect(inbox.at(DONE_DIR)!.files.get(file)).toBe(JSON.stringify(result));
  });

  it("imports without package: workout stays unknown", async () => {
    const { inbox, data } = await setup();
    inbox.files.set("a.json", JSON.stringify(makeResult()));
    const report = await importResults(inbox, data, now);
    expect(report.imported).toBe(1);
    const outcome = report.outcomes[0]!;
    expect(outcome.status === "imported" && outcome.entry.workout).toBeUndefined();
  });

  it("ignores a package whose workout id does not match", async () => {
    const { inbox, data } = await setup();
    await withPackage(data);
    inbox.files.set("a.json", JSON.stringify(makeResult({ workoutId: "gibt-es-nicht" })));
    const report = await importResults(inbox, data, now);
    const outcome = report.outcomes[0]!;
    expect(outcome.status).toBe("imported");
    expect(outcome.status === "imported" && outcome.entry.workout).toBeUndefined();
  });

  it("ignores a broken package file", async () => {
    const { inbox, data } = await setup();
    (await data.folder("pakete", true))!.files.set(`${examplePackage.id}.json`, "{kaputt");
    inbox.files.set("a.json", JSON.stringify(makeResult()));
    expect((await importResults(inbox, data, now)).imported).toBe(1);
  });

  it("detects duplicates by result id, keeps the history entry and moves the copy to erledigt/", async () => {
    const { inbox, data } = await setup();
    const result = makeResult();
    inbox.files.set("erstes.json", JSON.stringify(result));
    await importResults(inbox, data, now);
    const before = data.at("historie/2026")!.files.get(`${result.id}.json`);

    inbox.files.set("zweites.json", JSON.stringify({ ...result, note: "geändert" }));
    const report = await importResults(inbox, data, () => new Date("2027-01-01T00:00:00Z"));

    expect(report).toMatchObject({ imported: 0, duplicates: 1 });
    expect(data.at("historie/2026")!.files.get(`${result.id}.json`)).toBe(before);
    expect([...inbox.at(DONE_DIR)!.files.keys()].sort()).toEqual(["erstes.json", "zweites.json"]);
  });

  it("does not overwrite a file of the same name in erledigt/", async () => {
    const { inbox, data } = await setup();
    (await inbox.folder(DONE_DIR, true))!.files.set("a.json", "alt");
    inbox.files.set("a.json", JSON.stringify(makeResult()));
    await importResults(inbox, data, now);
    const done = inbox.at(DONE_DIR)!.files;
    expect(done.get("a.json")).toBe("alt");
    expect(done.has("a-2.json")).toBe(true);
  });

  it("files results by the year they were finished in", async () => {
    const { inbox, data } = await setup();
    const result = makeResult({ started: "2026-12-31T23:30:00+00:00", finished: "2027-01-01T00:10:00+00:00" });
    inbox.files.set("a.json", JSON.stringify(result));
    await importResults(inbox, data, now);
    expect(data.at("historie/2027")!.files.has(`${result.id}.json`)).toBe(true);
  });

  it.each([
    ["kein JSON", "{nicht json", /Kein gültiges JSON/],
    ["falsches Schema", JSON.stringify({ hallo: "welt" }), /Kein FITCORE-Ergebnis/],
    ["unbekannte Version", JSON.stringify({ ...makeResult(), v: 2 }), /Kein FITCORE-Ergebnis \(v:/],
    ["Pfad in der ID", JSON.stringify({ ...makeResult(), id: "../../evil" }), /Kein FITCORE-Ergebnis \(id:/],
    ["Ende vor Start", JSON.stringify(makeResult({ finished: "2026-12-15T11:00:00+01:00" })), /Ende liegt vor dem Start/],
    ["zu lange Notiz", JSON.stringify(makeResult({ note: "x".repeat(1001) })), /note/],
  ])("rejects %s and moves it to fehlerhaft/", async (_label, text, reason) => {
    const { inbox, data } = await setup();
    inbox.files.set("x.json", text);
    const report = await importResults(inbox, data, now);
    expect(report.rejected).toBe(1);
    const outcome = report.outcomes[0]!;
    expect(outcome.status).toBe("rejected");
    expect(outcome.status === "rejected" && outcome.reason).toMatch(reason);
    expect(inbox.at(REJECTED_DIR)!.files.get("x.json")).toBe(text);
    expect(data.at("historie")!.folders.size).toBe(0);
  });

  it("rejects files above the size limit without parsing them", async () => {
    const { inbox, data } = await setup();
    const big = JSON.stringify(makeResult({ note: "x" })) + " ".repeat(MAX_RESULT_FILE_BYTES);
    inbox.files.set("gross.json", big);
    const report = await importResults(inbox, data, now);
    expect(report.outcomes[0]).toMatchObject({ status: "rejected", reason: expect.stringMatching(/zu groß/) });
  });

  it("ignores other files and subfolders", async () => {
    const { inbox, data } = await setup();
    inbox.files.set("foto.jpg", "x");
    inbox.files.set("liesmich.txt", "x");
    (await inbox.folder(DONE_DIR, true))!.files.set("alt.json", JSON.stringify(makeResult()));
    const report = await importResults(inbox, data, now);
    expect(report.outcomes).toEqual([]);
    expect(inbox.files.size).toBe(2);
  });

  it("accepts upper-case .JSON", async () => {
    const { inbox, data } = await setup();
    inbox.files.set("ERGEBNIS.JSON", JSON.stringify(makeResult()));
    expect((await importResults(inbox, data, now)).imported).toBe(1);
  });

  it("keeps going after one file fails and reports it", async () => {
    const { inbox, data } = await setup();
    const a = makeResult();
    const b = makeResult({ id: "7a1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a6b" });
    inbox.files.set("a.json", JSON.stringify(a));
    inbox.files.set("b.json", JSON.stringify(b));
    inbox.lockedFiles.add("a.json");

    const report = await importResults(inbox, data, now);

    expect(report).toMatchObject({ imported: 1, failed: 1 });
    expect(report.outcomes[0]).toMatchObject({ file: "a.json", status: "failed" });
    // The copy in erledigt/ exists, the original could not be removed: next run sees a duplicate, no data lost.
    expect(inbox.files.has("a.json")).toBe(true);
    inbox.lockedFiles.clear();
    const again = await importResults(inbox, data, now);
    expect(again).toMatchObject({ imported: 0, duplicates: 1 });
    expect(inbox.files.size).toBe(0);
  });

  it("reads imported entries back newest first", async () => {
    const { inbox, data } = await setup();
    const older = makeResult();
    const newer = makeResult({
      id: "9b1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a6b",
      started: "2027-01-03T07:00:00+01:00",
      finished: "2027-01-03T07:40:00+01:00",
    });
    inbox.files.set("a.json", JSON.stringify(older));
    inbox.files.set("b.json", JSON.stringify(newer));
    await importResults(inbox, data, now);

    const history = await loadHistory(data);
    expect(history.entries.map((e) => e.result.id)).toEqual([newer.id, older.id]);
    expect(history.problems).toEqual([]);
  });
});

describe("checkResultText", () => {
  it("accepts a result as the player writes it", () => {
    const result = makeResult();
    expect(checkResultText(JSON.stringify(result, null, 2))).toEqual({ ok: true, result });
  });
});
