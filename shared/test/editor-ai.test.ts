import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exerciseCatalogSchema } from "../src/exercise.ts";
import { buildPrompt, extractJson, parseAiAnswer } from "../src/ai.ts";
import { editItem, emptyWorkout, fromEditable, move, toEditable } from "../src/editor.ts";
import { generatePackage, itemFor, usableExercises, type ItemEnv } from "../src/generator.ts";
import { defaultLocations } from "../src/profile.ts";
import { defaultSettings } from "../src/settings.ts";

const catalog = exerciseCatalogSchema.parse(JSON.parse(readFileSync(new URL("../../data/uebungen/uebungen.json", import.meta.url), "utf8"))).exercises;
const byId = new Map(catalog.map((e) => [e.id, e]));
const loc = structuredClone(defaultLocations().locations[1]!); // Arbeit
loc.equipment[0]!.weightsKg = [5, 10, 15, 20];
loc.equipment[1]!.weightsKg = [12, 16];
const env: ItemEnv = { catalog, location: loc, prefs: {}, settings: defaultSettings().generator };
const usable = usableExercises(env);
const pick = (pred: (id: string) => boolean) => usable.find((e) => pred(e.id))!;

describe("Workout-Editor", () => {
  const gen = generatePackage({ ...env, window: [30, 45], size: 8, history: [], now: new Date("2026-12-16T18:00:00Z"), seed: "ed" });

  it("bearbeiten ohne Änderung ergibt dasselbe Workout und dieselben Verweise", () => {
    const w = gen.workouts[0]!;
    const back = fromEditable(toEditable(w), { catalog: byId, settings: env.settings }, w.reasons);
    expect(back.errors).toEqual([]);
    expect(back.workout!.workout).toEqual(w.workout);
    expect(back.workout!.refs).toEqual(w.refs);
  });

  it("Übung ersetzen, verschieben, löschen hält die Verweise richtig", () => {
    const e = toEditable(gen.workouts[0]!);
    const main = e.b.findIndex((b) => b.t === "metcon");
    const swing = pick((id) => id.includes("kettlebell-swing"));
    e.b[main]!.x[0] = editItem(env, swing, { r: 15, kg: 13 });
    expect(e.b[main]!.x[0]!.item.kg).toBe(12); // snapped to an available weight
    e.b[main]!.x = move(e.b[main]!.x, 0, 1);
    e.b[main]!.x.splice(2, 1);
    const back = fromEditable(e, { catalog: byId, settings: env.settings });
    const ref = back.workout!.refs.find((r) => r.id === swing.id)!;
    expect(ref).toMatchObject({ block: main, item: 1 });
    expect(back.workout!.workout.b[main]!.x[1]!.n).toBe(swing.nameDe);
  });

  it("meldet Fehler (leer, ohne Namen) und Warnungen (Sicherheitsgrenzen)", () => {
    const e = emptyWorkout();
    e.name = " ";
    expect(fromEditable(e, { catalog: byId, settings: env.settings }).errors.length).toBeGreaterThan(0);
    const jumps = usable.filter((x) => x.impact).slice(0, 3);
    const w = emptyWorkout();
    w.b[0]!.x = jumps.map((j) => editItem(env, j));
    const check = fromEditable(w, { catalog: byId, settings: env.settings });
    expect(check.errors).toEqual([]);
    expect(check.warnings.join(" ")).toMatch(/Sprüngen/);
  });

  it("Einzelübung mit Alternativen am Ort", () => {
    const ex = pick((id) => id === "push-up");
    const { item, alt } = itemFor(env, ex);
    expect(item.r).toBeGreaterThan(0);
    expect(alt.length).toBeGreaterThan(0);
    for (const a of alt) expect(usable.some((u) => u.id === a)).toBe(true);
    expect(move([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
  });
});

describe("KI-Brücke", () => {
  it("Prompt nennt Ort, Gewichte, Regeln und Übungs-IDs, aber keine Beschwerden", () => {
    const p = buildPrompt({ env, window: [30, 45], count: 2, kinds: ["metcon", "strength"], recent: { metcon: 3 }, wish: "Oberkörper" });
    expect(p).toMatch(/Ort: Arbeit/);
    expect(p).toMatch(/5, 10, 15, 20 kg/);
    expect(p).toMatch(/höchstens 2 Übungen mit Sprüngen/);
    expect(p).toMatch(/push-up – /);
    expect(p).toMatch(/Wunsch: Oberkörper/);
    expect(p).not.toMatch(/Beschwerde/);
  });

  it("findet JSON in Code-Block oder Text", () => {
    expect(extractJson('Hier:\n```json\n{"a":1}\n```\nViel Spaß')).toBe('{"a":1}');
    expect(extractJson('Text {"a":{"b":2}} Ende')).toBe('{"a":{"b":2}}');
    expect(extractJson("nichts")).toBeNull();
  });

  const answer = (workouts: unknown) => "Gern!\n```json\n" + JSON.stringify({ workouts }) + "\n```";
  const squat = pick((id) => id.includes("goblet-squat"));
  const row = pick((id) => id.includes("dumbbell") && byId.get(id)!.patterns[0] === "Pull");

  it("übernimmt gültige Workouts, rundet kg auf vorhandene Gewichte, ergänzt Alternativen", () => {
    const res = parseAiAnswer(
      answer([
        {
          name: "KI Kraft",
          kind: "strength",
          min: 40,
          load: 3,
          why: "Beine und Zug",
          blocks: [{ type: "strength", format: "sets", rounds: 4, items: [{ id: squat.id, reps: 8, kg: 17 }, { id: row.id, reps: 10, kg: 10 }, { id: "gibt-es-nicht", reps: 5 }] }],
        },
      ]),
      env,
    );
    expect(res.workouts).toHaveLength(1);
    const w = res.workouts[0]!;
    expect(w.workout.b[0]!.x[0]!.kg).toBe(15);
    expect(w.refs.map((r) => r.id)).toEqual([squat.id, row.id]);
    expect(w.reasons.join(" ")).toMatch(/KI: Beine und Zug/);
    expect(res.problems.join(" ")).toMatch(/unbekannte Übung/);
  });

  it("lehnt ab: kaputtes JSON, falsches Format, zu groß, Sicherheitsregeln, Übungen die hier nicht gehen", () => {
    expect(parseAiAnswer("{kaputt}", env).problems[0]).toMatch(/fehlerhaft/);
    expect(parseAiAnswer('{"workouts":[]}', env).problems[0]).toMatch(/Format/);
    expect(parseAiAnswer("x".repeat(70_000), env).problems[0]).toMatch(/zu lang/);
    const jumps = usable.filter((x) => x.impact).slice(0, 4);
    const unsafe = parseAiAnswer(answer([{ name: "Sprünge", kind: "metcon", min: 30, load: 3, blocks: [{ type: "metcon", format: "amrap", cap: 20, items: jumps.map((j) => ({ id: j.id, reps: 10 })) }] }]), env);
    expect(unsafe.workouts).toEqual([]);
    expect(unsafe.problems[0]).toMatch(/Sicherheitsregeln/);
    const barbell = catalog.find((e) => e.equipment.includes("barbell"))!;
    const notHere = parseAiAnswer(answer([{ name: "LH", kind: "strength", min: 30, load: 3, blocks: [{ type: "strength", format: "sets", rounds: 3, items: [{ id: barbell.id, reps: 5 }] }] }]), env);
    expect(notHere.workouts).toEqual([]);
    expect(notHere.problems[0]).toMatch(/geht hier nicht/);
  });

  it("Name einer Übung statt ID wird zugeordnet", () => {
    const res = parseAiAnswer(answer([{ name: "N", kind: "metcon", min: 30, load: 2, blocks: [{ type: "metcon", format: "amrap", cap: 15, items: [{ id: byId.get("push-up")!.nameDe, reps: 10 }, { id: squat.id, reps: 12 }] }] }]), env);
    expect(res.workouts[0]!.refs[0]!.id).toBe("push-up");
  });
});
