import dictionary from "../../data/uebungen/woerterbuch.json" with { type: "json" };
import { PackageError } from "./package-error.ts";
import { blockFormats, blockTypes, workoutKinds, type Alternative, type Block, type Item, type Package, type PackageWorkout } from "./schema.ts";

// Compact binary form of a package (link format 2, see docs/Datenformate.md): exercise numbers instead of
// texts, varints instead of JSON. Lossless: whatever has no number is written as text.
// The bytes come from a link and are untrusted. The reader only checks the structure; the caller
// validates the result with Zod.

type Entry = readonly [id: string, name: string, cue?: string];
const ENTRIES = dictionary.entries as unknown as readonly Entry[];
const NUMBER_BY_NAME = new Map(ENTRIES.map((e, i) => [e[1], i]));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Same limits as packageSchema, checked before anything is allocated. */
const MAX_WORKOUTS = 12;
const MAX_BLOCKS = 8;
const MAX_ITEMS = 30;

/**
 * Phrases the generator writes into workout names, cues and best results. Each is stored as one control
 * character (U+0001 for the first). Old links depend on the order: append only, 31 at most.
 */
const PHRASES = [
  ...["Kniebeuge", "Hüftscharnier", "Druck", "Zug", "Ausfallschritt", "Rumpf", "Tragen", "Ausdauer", "Plyometrie", "Rotation"],
  ...["Mobilität", "Dehnung", "Isolation", "Hüftabduktion", "AMRAP ", "EMOM ", "For Time ", "BW ", "Hybrid ", "Kraft · "],
  ...["Locker · ", "′ · ", " Rd. · ", ", ", " · ", "langsam, sauber", "3 Sek. absenken"],
  ...["Gewicht wählen, mit dem 8 saubere Wdh. gehen", " Runden", " Wdh"],
];
const PHRASE_CHAR = new Map(PHRASES.map((p, i) => [p, String.fromCharCode(i + 1)]));
const PHRASE_PATTERN = new RegExp([...PHRASES].sort((a, b) => b.length - a.length).map((p) => p.replaceAll(".", "\\.")).join("|"), "g");
/** Marks a text that itself contains control characters and is stored unchanged. */
const RAW = "\u001f";

function shorten(s: string): string {
  if (/[\u0000-\u001f]/.test(s)) return RAW + s;
  return s.replace(PHRASE_PATTERN, (p) => PHRASE_CHAR.get(p)!);
}

function expand(s: string): string {
  if (s.startsWith(RAW)) return s.slice(1);
  return s.replace(/[\u0000-\u001f]/g, (c) => {
    const phrase = PHRASES[c.charCodeAt(0) - 1];
    if (phrase === undefined) throw broken();
    return phrase;
  });
}

const enum_ = <T extends string>(list: readonly T[], i: number): T => {
  const value = list[i];
  if (value === undefined) throw broken();
  return value;
};
const broken = () => new PackageError("bad-encoding", "Paketdaten sind beschädigt oder unvollständig");

// ---------- bytes ----------

class Writer {
  private readonly out: number[] = [];
  byte(n: number): void {
    this.out.push(n & 0xff);
  }
  /** Non-negative integer, 7 bits per byte. */
  int(n: number): void {
    while (n > 0x7f) {
      this.out.push((n & 0x7f) | 0x80);
      n = Math.floor(n / 128);
    }
    this.out.push(n);
  }
  bytes(b: Uint8Array): void {
    for (const x of b) this.out.push(x);
  }
  text(s: string): void {
    const b = new TextEncoder().encode(shorten(s));
    this.int(b.length);
    this.bytes(b);
  }
  /** Quarter steps (kilograms, minutes) take one or two bytes, anything else a full double. */
  decimal(n: number): void {
    if (Number.isInteger(n * 4)) return this.int(n * 8);
    this.int(1);
    this.bytes(new Uint8Array(new Float64Array([n]).buffer));
  }
  done(): Uint8Array {
    return Uint8Array.from(this.out);
  }
}

class Reader {
  private pos = 0;
  private readonly data: Uint8Array;
  constructor(data: Uint8Array) {
    this.data = data;
  }
  byte(): number {
    const b = this.data[this.pos++];
    if (b === undefined) throw broken();
    return b;
  }
  int(): number {
    let n = 0;
    for (let shift = 1; shift <= 2 ** 28; shift *= 128) {
      const b = this.byte();
      n += (b & 0x7f) * shift;
      if (b < 0x80) return n;
    }
    throw broken();
  }
  count(max: number): number {
    const n = this.int();
    if (n > max) throw broken();
    return n;
  }
  bytes(length: number): Uint8Array {
    if (length > this.data.length - this.pos) throw broken();
    this.pos += length;
    return this.data.slice(this.pos - length, this.pos);
  }
  text(): string {
    const bytes = this.bytes(this.int());
    let s: string;
    try {
      s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      throw broken();
    }
    return expand(s);
  }
  decimal(): number {
    const n = this.int();
    if (n % 8 !== 1) return n / 8;
    return new Float64Array(this.bytes(8).buffer)[0]!;
  }
  end(): void {
    if (this.pos !== this.data.length) throw broken();
  }
}

// ---------- package ----------

// First number of an item: which fields follow. Frequent flags sit in the low 7 bits (one byte).
const F = { text: 1, r: 2, s: 4, kg: 8, cueStandard: 16, m: 32, cal: 64, cueText: 128 } as const;
/** Number of alternatives (0–2), stored above the flags. */
const ALT_SHIFT = 256;

const PER_SIDE = "je Seite";
const SEPARATOR = " · ";

/** The standard cue with a hint in the middle, as the generator builds it: "je Seite · hint · cue". */
function withHint(standard: string, hint: string): string {
  if (standard === PER_SIDE) return PER_SIDE + SEPARATOR + hint;
  const start = PER_SIDE + SEPARATOR;
  return standard.startsWith(start) ? start + hint + SEPARATOR + standard.slice(start.length) : hint + SEPARATOR + standard;
}

/** The hint in a cue, or undefined if the cue is not the standard cue plus a hint. */
function hintIn(cue: string, standard: string): string | undefined {
  const empty = withHint(standard, "");
  const at = standard.startsWith(PER_SIDE) && (standard === PER_SIDE || standard.startsWith(PER_SIDE + SEPARATOR)) ? PER_SIDE.length + SEPARATOR.length : 0;
  const hint = cue.slice(at, cue.length - (empty.length - at));
  return hint && withHint(standard, hint) === cue ? hint : undefined;
}

function writeAmounts(w: Writer, x: Alternative & Pick<Item, "cal">): void {
  if (x.r !== undefined) w.int(x.r);
  if (x.s !== undefined) w.int(x.s);
  if (x.m !== undefined) w.int(x.m);
  if (x.cal !== undefined) w.int(x.cal);
  if (x.kg !== undefined) w.decimal(x.kg);
}

function writeItem(w: Writer, x: Item): void {
  const number = NUMBER_BY_NAME.get(x.n);
  const known = number === undefined ? undefined : ENTRIES[number]![2];
  const standard = x.cue !== undefined && x.cue === known;
  const hint = x.cue !== undefined && known !== undefined && !standard ? hintIn(x.cue, known) : undefined;
  let flags = (x.alt?.length ?? 0) * ALT_SHIFT;
  if (number === undefined) flags += F.text;
  if (x.r !== undefined) flags += F.r;
  if (x.s !== undefined) flags += F.s;
  if (x.m !== undefined) flags += F.m;
  if (x.cal !== undefined) flags += F.cal;
  if (x.kg !== undefined) flags += F.kg;
  if (standard || hint !== undefined) flags += F.cueStandard;
  if (x.cue !== undefined && !standard) flags += F.cueText;
  w.int(flags);
  if (number === undefined) w.text(x.n);
  else w.int(number);
  writeAmounts(w, x);
  if (x.cue !== undefined && !standard) w.text(hint ?? x.cue);
  for (const a of x.alt ?? []) writeItem(w, a);
}

function readItem(r: Reader, nested = false): Item {
  const flags = r.int();
  const has = (f: number) => (flags & f) !== 0;
  const altCount = Math.floor(flags / ALT_SHIFT);
  if (altCount > 2 || (nested && altCount > 0)) throw broken();
  let item: Item;
  let cue: string | undefined;
  if (has(F.text)) item = { n: r.text() };
  else {
    const number = r.int();
    const entry = ENTRIES[number];
    if (!entry)
      throw new PackageError("unknown-exercise", "Das Paket enthält Übungen, die diese Player-Version noch nicht kennt. Bitte den Player mit Internet öffnen, aktualisieren und das Paket noch einmal laden.");
    item = { n: entry[1] };
    cue = entry[2];
  }
  if (has(F.r)) item.r = r.int();
  if (has(F.s)) item.s = r.int();
  if (has(F.m)) item.m = r.int();
  if (has(F.cal)) item.cal = r.int();
  if (has(F.kg)) item.kg = r.decimal();
  // cueStandard: from the dictionary, cueText: from the link, both: the standard cue with a hint.
  // If the cue of an exercise was dropped later, the exercise still works without it.
  const standard = has(F.cueStandard) ? cue : undefined;
  const own = has(F.cueText) ? r.text() : undefined;
  const text = own !== undefined && standard !== undefined ? withHint(standard, own) : (own ?? standard);
  // A longer dictionary cue than today must not push an old link over the limit of the schema.
  if (text !== undefined) item.cue = text.slice(0, 200);
  if (altCount > 0) item.alt = Array.from({ length: altCount }, () => readItem(r, true));
  return item;
}

function writeBlock(w: Writer, b: Block): void {
  const fmt = b.fmt === undefined ? 0 : blockFormats.indexOf(b.fmt) + 1;
  w.byte(blockTypes.indexOf(b.t) + fmt * 4 + (b.cap !== undefined ? 32 : 0) + (b.rounds !== undefined ? 64 : 0));
  if (b.cap !== undefined) w.decimal(b.cap);
  if (b.rounds !== undefined) w.int(b.rounds);
  w.int(b.x.length);
  for (const x of b.x) writeItem(w, x);
}

function readBlock(r: Reader): Block {
  const head = r.byte();
  const fmt = (head >> 2) & 7;
  return {
    t: enum_(blockTypes, head & 3),
    ...(fmt > 0 ? { fmt: enum_(blockFormats, fmt - 1) } : {}),
    ...(head & 32 ? { cap: r.decimal() } : {}),
    ...(head & 64 ? { rounds: r.int() } : {}),
    x: Array.from({ length: r.count(MAX_ITEMS) }, () => readItem(r)),
  };
}

/** Short workout id, unique together with the package id: w1 … w12. */
export const shortWorkoutId = (index: number): string => `w${index + 1}`;

function writeWorkout(w: Writer, x: PackageWorkout, index: number): void {
  const ownId = x.id !== shortWorkoutId(index);
  w.byte(workoutKinds.indexOf(x.kind) + x.load * 8 + (x.best !== undefined ? 32 : 0) + (ownId ? 64 : 0));
  if (ownId) w.text(x.id);
  w.text(x.name);
  w.int(x.min);
  if (x.best !== undefined) w.text(x.best);
  w.int(x.b.length);
  for (const b of x.b) writeBlock(w, b);
}

function readWorkout(r: Reader, index: number): PackageWorkout {
  const head = r.byte();
  return {
    kind: enum_(workoutKinds, head & 7),
    load: ((head >> 3) & 3) as PackageWorkout["load"], // 0 is rejected by packageSchema
    id: head & 64 ? r.text() : shortWorkoutId(index),
    name: r.text(),
    min: r.int(),
    ...(head & 32 ? { best: r.text() } : {}),
    b: Array.from({ length: r.count(MAX_BLOCKS) }, () => readBlock(r)),
  };
}

/** Expects a package that passed packageSchema. */
export function packCompact(pkg: Package): Uint8Array {
  const w = new Writer();
  const binaryId = UUID.test(pkg.id);
  w.byte(binaryId ? 1 : 0);
  if (binaryId) w.bytes(Uint8Array.from(pkg.id.replaceAll("-", "").match(/../g)!, (h) => parseInt(h, 16)));
  else w.text(pkg.id);
  w.text(pkg.created);
  w.text(pkg.loc);
  w.int(pkg.win[0]);
  w.int(pkg.win[1]);
  w.int(pkg.w.length);
  pkg.w.forEach((x, i) => writeWorkout(w, x, i));
  return w.done();
}

/** Reads untrusted bytes. The result still has to pass packageSchema. */
export function unpackCompact(data: Uint8Array): unknown {
  const r = new Reader(data);
  const head = r.byte();
  if (head > 1) throw broken();
  const hex = head === 1 ? Array.from(r.bytes(16), (b) => b.toString(16).padStart(2, "0")).join("") : "";
  const pkg = {
    v: 1,
    id: head === 1 ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-") : r.text(),
    created: r.text(),
    loc: r.text(),
    win: [r.int(), r.int()],
    w: Array.from({ length: r.count(MAX_WORKOUTS) }, (_, i) => readWorkout(r, i)),
  };
  r.end();
  return pkg;
}
