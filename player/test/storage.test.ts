import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Result } from "@fitcore/shared";
import { addResult, countBrokenResults, loadResults, loadSession, markResultSent, pruneResults, saveSession, type Session } from "../src/storage.ts";

const RESULTS = "fitcore-player:results";
const ASIDE = "fitcore-player:results-broken";

let store: Map<string, string>;
/** Keys whose next writes fail, like a full storage. */
let full: Set<string>;

beforeEach(() => {
  store = new Map();
  full = new Set();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full.has(k)) throw new Error("voll");
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
  });
});

const result = (n: number): Result => ({
  v: 1,
  id: `3f1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a${String(n).padStart(2, "0")}`,
  packageId: "3f1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a99",
  workoutId: "w1",
  started: "2026-12-16T10:00:00Z",
  finished: "2026-12-16T10:40:00Z",
  items: [],
});
const good = (n: number, sentAt: string | null = null) => ({ result: result(n), sentAt });
const damaged = { result: { ...result(9), rpe: "kaputt" }, sentAt: null };
const stored = () => JSON.parse(store.get(RESULTS)!) as unknown[];

describe("Ergebnisse im Speicher", () => {
  it("ein beschädigtes Ergebnis verdeckt die anderen nicht", () => {
    store.set(RESULTS, JSON.stringify([good(1), damaged, null, good(2)]));
    expect(loadResults().map((r) => r.result.id)).toEqual([result(1).id, result(2).id]);
    expect(countBrokenResults()).toBe(2);
  });

  it("Speichern, Senden und Aufräumen lassen das beschädigte Ergebnis stehen", () => {
    store.set(RESULTS, JSON.stringify([good(1, "2026-01-01T00:00:00Z"), damaged, good(2)]));
    expect(addResult(result(3))).toBe(true);
    markResultSent(result(3).id);
    pruneResults(Date.parse("2026-12-20T00:00:00Z"));
    expect(loadResults().map((r) => [r.result.id, r.sentAt !== null])).toEqual([[result(2).id, false], [result(3).id, true]]);
    expect(stored()).toContainEqual(damaged);
  });

  it("der Start der App ändert eine nicht lesbare Liste nicht", () => {
    store.set(RESULTS, "[{ halb");
    pruneResults();
    expect(store.get(RESULTS)).toBe("[{ halb");
    expect(countBrokenResults()).toBe(1);
  });

  it("legt eine nicht lesbare Liste vor dem nächsten Ergebnis beiseite", () => {
    store.set(RESULTS, "[{ halb");
    expect(addResult(result(1))).toBe(true);
    expect(loadResults()).toHaveLength(1);
    expect(JSON.parse(store.get(ASIDE)!)).toEqual(["[{ halb"]);
    expect(countBrokenResults()).toBe(1);
  });

  it("überschreibt nichts, wenn das Beiseitelegen scheitert", () => {
    store.set(RESULTS, "[{ halb");
    full.add(ASIDE);
    expect(addResult(result(1))).toBe(false);
    expect(store.get(RESULTS)).toBe("[{ halb");
  });
});

describe("laufendes Training", () => {
  const session: Session = { packageId: "p", workoutId: "w", started: "2026-12-16T10:00:00Z", swaps: {}, timers: {}, rounds: 3 };

  it("behält das angefangene Ergebnisformular", () => {
    const form = { note: "Lief gut", rpe: 9, complaintArea: "Knie links", kg: { "1.0": "17," } };
    saveSession({ ...session, form });
    expect(loadSession()?.form).toEqual(form);
  });

  it("ein beschädigtes Formular kostet nicht das Training", () => {
    store.set("fitcore-player:session", JSON.stringify({ ...session, form: { rpe: "neun" } }));
    expect(loadSession()).toMatchObject({ rounds: 3 });
    expect(loadSession()?.form).toBeUndefined();
  });
});
