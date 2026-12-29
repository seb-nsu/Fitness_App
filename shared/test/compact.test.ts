import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { packCompact, shortWorkoutId, unpackCompact } from "../src/compact.ts";
import { DICTIONARY_FILE, buildDictionary, dictionarySchema, serializeDictionary, type Dictionary } from "../src/dictionary-build.ts";
import { exerciseCatalogSchema } from "../src/exercise.ts";
import { generatePackage, toPackage } from "../src/generator.ts";
import { PackageError, decodePackage, deflateRaw, encodePackage, extractPackageData, inflateRaw, fromBase64Url, toBase64Url, validatePackage, type Package } from "../src/index.ts";
import { defaultLocations } from "../src/profile.ts";
import { defaultSettings } from "../src/settings.ts";

const root = new URL("../../", import.meta.url);
const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const example: Package = readJson("examples/paket-arbeit.json");
const links: { format1: string; format2: string; format2Package: Package } = readJson("shared/test/links.json");
const catalog = exerciseCatalogSchema.parse(readJson("data/uebungen/uebungen.json")).exercises;
const dictionary = dictionarySchema.parse(readJson(DICTIONARY_FILE)) as Dictionary;

function generated(locationIndex: number, seed: string, size = 8): Package {
  const location = defaultLocations().locations[locationIndex]!;
  for (const e of location.equipment) if (e.weightsKg) e.weightsKg = [6, 8, 12.5, 16];
  const gen = generatePackage({ catalog, location, prefs: {}, window: [30, 45], size, settings: defaultSettings().generator, history: [], now: new Date("2026-12-29T12:00:00Z"), seed });
  return toPackage(gen, { id: crypto.randomUUID(), created: "2026-12-29", locationName: location.name, workoutId: shortWorkoutId });
}

const compactLink = async (bytes: Uint8Array) => `2.${toBase64Url(await deflateRaw(bytes))}`;
const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof PackageError ? e.code : `unerwartet: ${String(e)}`),
  );

describe("alte und neue Links", () => {
  it("liest einen Link aus Phase 0 (Format 1, JSON mit UUIDs) unverändert", async () => {
    expect(await decodePackage(links.format1)).toEqual(example);
  });

  it("liest einen festgehaltenen Link in Format 2 (Nummern und Phrasen dürfen sich nie verschieben)", async () => {
    // If only a name or cue in the catalogue was corrected, renew the expected package, never the link.
    expect(await decodePackage(links.format2)).toEqual(links.format2Package);
  });

  it("erkennt Format 2 im ganzen Link und als bloße Daten", () => {
    expect(extractPackageData(`https://example.org/#p=${links.format2}`)).toBe(links.format2);
    expect(extractPackageData(links.format2)).toBe(links.format2);
  });
});

describe("Format 2 ist verlustfrei", () => {
  it("für generierte Pakete an allen Orten", async () => {
    for (let loc = 0; loc < 4; loc++)
      for (const size of [6, 8, 12]) {
        const pkg = generated(loc, `s${loc}-${size}`, size);
        expect(await decodePackage(await encodePackage(pkg))).toEqual(pkg);
      }
  });

  it("für jede Übung mit Standard-Hinweis, mit Zusatz und mit eigenem Hinweis", async () => {
    const items = dictionary.entries.flatMap(([, n, cue]) => {
      const middle = cue?.startsWith("je Seite") ? cue.replace(/^je Seite( · )?/, (m) => (m === "je Seite" ? "je Seite · langsam, sauber" : "je Seite · langsam, sauber · ")) : `langsam, sauber · ${cue ?? "x"}`;
      return [{ n, r: 10, ...(cue ? { cue } : {}) }, { n, cue: middle }, { n, cue: "eigener Hinweis" }, { n }];
    });
    for (let i = 0; i < items.length; i += 176) {
      const pkg = structuredClone(example);
      pkg.w.forEach((w, wi) => (w.b = [{ t: "metcon", x: items.slice(i + wi * 22, i + wi * 22 + 22) }].filter((b) => b.x.length > 0) as typeof w.b));
      pkg.w.forEach((w) => w.b.length === 0 && (w.b = [{ t: "metcon", x: [{ n: "Rest" }] }]));
      expect(unpackCompact(packCompact(pkg))).toEqual(pkg);
    }
  });

  it("für freie Texte, krumme Gewichte, Steuerzeichen, Umlaute und fremde IDs", async () => {
    const pkg = structuredClone(example);
    pkg.id = pkg.id.toUpperCase();
    pkg.created = "2026-12-29T10:00:00+01:00";
    pkg.w[0]!.id = "w2";
    pkg.w[1]!.id = "w1";
    pkg.w[2]!.name = "AMRAP \u0001 Rd. · Zug, 🏋️ ′";
    pkg.w[3]!.best = "6 Runden + 12 Wdh";
    pkg.w[0]!.b = [{ t: "strength", fmt: "tabata", cap: 7.3, rounds: 100, x: [{ n: "Eigene Übung", r: 0, s: 100_000, m: 5, cal: 12, kg: 12.35, alt: [{ n: "B", kg: 0.1 }, { n: "Liegestütz", kg: 2.25 }] }] }];
    expect(await decodePackage(await encodePackage(validatePackage(pkg)))).toEqual(pkg);
  });
});

describe("Format 2 als unsichere Eingabe", () => {
  it("abgeschnittene Daten und angehängte Bytes werden abgelehnt", async () => {
    const bytes = await inflateRaw(fromBase64Url(links.format2.slice(2)));
    for (let i = 0; i < bytes.length; i++) expect(() => unpackCompact(bytes.slice(0, i))).toThrow(PackageError);
    expect(() => unpackCompact(Uint8Array.from([...bytes, 0]))).toThrow(PackageError);
  });

  it("veränderte Bytes ergeben ein gültiges Paket oder einen PackageError, nie etwas anderes", async () => {
    const bytes = await inflateRaw(fromBase64Url(links.format2.slice(2)));
    for (let i = 0; i < bytes.length; i++) {
      const changed = bytes.slice();
      changed[i] = (changed[i]! + 1 + ((i * 37) % 254)) & 0xff;
      expect(await codeOf(compactLink(changed).then(decodePackage))).toMatch(/^(ok|invalid|bad-encoding|unknown-exercise|too-large)$/);
    }
  });

  it("unbekannte Übungsnummer nennt den Ausweg (Player aktualisieren)", async () => {
    // Header, one workout, one block, one item with a number after the end of the dictionary.
    const n = dictionary.entries.length;
    const bytes = Uint8Array.from([0, 1, 97, 1, 97, 1, 97, 30, 45, 1, 8, 1, 97, 30, 1, 0, 1, 0, (n & 0x7f) | 0x80, n >> 7]);
    const error = await decodePackage(await compactLink(bytes)).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "unknown-exercise", message: expect.stringMatching(/aktualisieren/) });
  });

  it("begrenzt auch, was die Nummern an Text ergeben (64 KB)", async () => {
    const longest = dictionary.entries.reduce((a, b) => ((b[2]?.length ?? 0) > (a[2]?.length ?? 0) ? b : a));
    const number = dictionary.entries.indexOf(longest);
    const item = [16, (number & 0x7f) | 0x80, number >> 7];
    const block = [0, 30, ...Array.from({ length: 30 }, () => item).flat()];
    const workout = (i: number) => [8, 1, 97 + i, 30, 8, ...Array.from({ length: 8 }, () => block).flat()];
    const head = [1, ...Array.from({ length: 16 }, () => 0), 10, ...Buffer.from("2026-12-29"), 1, 97, 30, 45, 12];
    const link = await compactLink(Uint8Array.from([...head, ...Array.from({ length: 12 }, (_, i) => workout(i)).flat()]));
    expect(link.length).toBeLessThan(2000);
    expect(await codeOf(decodePackage(link))).toBe("too-large");
  });
});

describe("Übungsnummern", () => {
  it("Datei ist aktuell und enthält jede Übung des Katalogs", () => {
    const text = readFileSync(new URL(DICTIONARY_FILE, root), "utf8").replaceAll("\r\n", "\n");
    expect(serializeDictionary(buildDictionary(catalog, dictionary))).toBe(text);
    const ids = new Set(dictionary.entries.map((e) => e[0]));
    expect(catalog.filter((e) => !ids.has(e.id))).toEqual([]);
  });

  it("die ersten 710 Nummern sind für immer vergeben", () => {
    const ids = dictionary.entries.slice(0, 710).map((e) => e[0]);
    expect(createHash("sha256").update(ids.join("\n")).digest("hex")).toBe("ffc3db7cefcd56ebc38fe98de419b030c66659db9e0a20fd90d5721b01102e9a");
  });

  it("gelöschte Übungen behalten ihre Nummer, neue kommen ans Ende", () => {
    const [a, b, c] = catalog as [(typeof catalog)[0], (typeof catalog)[0], (typeof catalog)[0]];
    const first = buildDictionary([b, c], null);
    const next = buildDictionary([a, { ...c, nameDe: "Neuer Name" }], first);
    expect(next.entries.map((e) => e[0])).toEqual([b.id, c.id, a.id]);
    expect(next.entries[1]![1]).toBe("Neuer Name");
  });
});
