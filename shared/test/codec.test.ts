import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MAX_PACKAGE_BYTES,
  PackageError,
  buildLink,
  decodePackage,
  deflateRaw,
  encodePackage,
  extractPackageData,
  fromBase64Url,
  resultFileName,
  resultSchema,
  toBase64Url,
  type Package,
} from "../src/index.ts";

const example: Package = JSON.parse(
  readFileSync(new URL("../../examples/paket-arbeit.json", import.meta.url), "utf8"),
);
const PLAYER_URL = "https://seb-nsu.github.io/fitcore-player/";

async function expectError(promise: Promise<unknown>, code: PackageError["code"]) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(PackageError);
  expect((error as PackageError).code).toBe(code);
}

async function encodeRaw(value: unknown): Promise<string> {
  return toBase64Url(await deflateRaw(new TextEncoder().encode(JSON.stringify(value))));
}

describe("base64url", () => {
  it("round-trips every length from 0 to 64", () => {
    for (let len = 0; len <= 64; len++) {
      const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + len) & 0xff);
      const text = toBase64Url(bytes);
      expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(Array.from(fromBase64Url(text))).toEqual(Array.from(bytes));
    }
  });

  it("matches Node's base64url", () => {
    const bytes = Uint8Array.from({ length: 257 }, (_, i) => (i * 101) & 0xff);
    expect(toBase64Url(bytes)).toBe(Buffer.from(bytes).toString("base64url"));
  });

  it("rejects characters outside the alphabet", () => {
    expect(() => fromBase64Url("abc+")).toThrow(PackageError);
    expect(() => fromBase64Url("ab=c")).toThrow(PackageError);
    expect(() => fromBase64Url("aböc")).toThrow(PackageError);
  });
});

describe("encodePackage / decodePackage", () => {
  it("round-trips the example package", async () => {
    const encoded = await encodePackage(example);
    expect(encoded).toMatch(/^2\.[A-Za-z0-9_-]+$/);
    expect(await decodePackage(encoded)).toEqual(example);
  });

  it("example package has 8 workouts and its link length is measured", async () => {
    expect(example.w).toHaveLength(8);
    const json = JSON.stringify(example);
    const link = await buildLink(PLAYER_URL, example);
    const data = link.split("#p=")[1]!;
    console.info(
      `[Messung] JSON ${new TextEncoder().encode(json).length} B → deflate+base64url ${data.length} Zeichen → Link ${link.length} Zeichen`,
    );
    // Safari handles links far longer than this; the bound only catches regressions in the format.
    expect(link.length).toBeLessThan(4000);
  });

  it("rejects packages that fail the schema", async () => {
    const tooFew = { ...example, w: example.w.slice(0, 5) };
    await expectError(decodePackage(await encodeRaw(tooFew)), "invalid");
    await expectError(decodePackage(await encodeRaw({ ...example, v: 2 })), "invalid");
    await expectError(decodePackage(await encodeRaw({ ...example, id: "not-a-uuid" })), "invalid");
    await expectError(decodePackage(await encodeRaw({ ...example, win: [45, 30] })), "invalid");
    const duplicate = { ...example, w: [...example.w.slice(0, 7), example.w[0]] };
    await expectError(decodePackage(await encodeRaw(duplicate)), "invalid");
  });

  it("refuses to encode an invalid package", async () => {
    await expectError(encodePackage({ ...example, loc: "" }), "invalid");
  });

  it("strips unknown fields such as health data that do not belong in a package", async () => {
    const withExtra = { ...example, complaint: { area: "Knie" } };
    const decoded = await decodePackage(await encodeRaw(withExtra));
    expect(decoded).not.toHaveProperty("complaint");
  });

  it("keeps text as plain strings (rendering must escape it)", async () => {
    const pkg = structuredClone(example);
    pkg.w[0]!.name = "<img src=x onerror=alert(1)>";
    const decoded = await decodePackage(await encodePackage(pkg));
    expect(decoded.w[0]!.name).toBe("<img src=x onerror=alert(1)>");
  });

  it("rejects garbage, broken compression and broken JSON", async () => {
    await expectError(decodePackage(""), "bad-encoding");
    await expectError(decodePackage("@@@"), "bad-encoding");
    await expectError(decodePackage(toBase64Url(new Uint8Array([1, 2, 3, 4, 5, 6, 7]))), "bad-compression");
    const notJson = toBase64Url(await deflateRaw(new TextEncoder().encode("{nope")));
    await expectError(decodePackage(notJson), "bad-json");
  });

  it("stops decompressing above 64 KB (zip bomb)", async () => {
    const bomb = toBase64Url(await deflateRaw(new Uint8Array(10 * 1024 * 1024).fill(32)));
    expect(bomb.length).toBeLessThan(20_000);
    await expectError(decodePackage(bomb), "too-large");
  });

  it("rejects links longer than the limit before decoding", async () => {
    await expectError(decodePackage("A".repeat(100_000)), "too-large");
  });

  it("refuses to encode a package above 64 KB", async () => {
    const big = structuredClone(example);
    for (const w of big.w) {
      w.b = Array.from({ length: 8 }, () => ({
        t: "metcon" as const,
        x: Array.from({ length: 30 }, (_, i) => ({ n: `Übung ${i} `.padEnd(80, "x"), cue: "y".repeat(200) })),
      }));
    }
    expect(new TextEncoder().encode(JSON.stringify(big)).length).toBeGreaterThan(MAX_PACKAGE_BYTES);
    await expectError(encodePackage(big), "too-large");
  });
});

describe("extractPackageData", () => {
  it("reads the data from a link, a hash or bare data", async () => {
    const link = await buildLink(PLAYER_URL, example);
    const data = link.split("#p=")[1]!;
    expect(extractPackageData(link)).toBe(data);
    expect(extractPackageData(`#p=${data}`)).toBe(data);
    expect(extractPackageData(`  ${data}\n`)).toBe(data);
    expect(extractPackageData("https://example.org/")).toBeNull();
    expect(extractPackageData("")).toBeNull();
  });

  it("buildLink drops an existing hash and never uses the query", async () => {
    const link = await buildLink(`${PLAYER_URL}#alt`, example);
    expect(link.startsWith(`${PLAYER_URL}#p=`)).toBe(true);
    expect(new URL(link).search).toBe("");
  });
});

describe("result", () => {
  const result = {
    v: 1,
    id: "0b6f2d4e-6a43-4f43-9c1e-2a0c4f1e7d11",
    packageId: example.id,
    workoutId: example.w[0]!.id,
    started: "2026-12-16T11:30:00.000Z",
    finished: "2026-12-16T12:05:00.000Z",
    score: { rounds: 6, reps: 20 },
    items: [{ block: 1, item: 0, swappedTo: 0 }],
    rpe: 8,
  };

  it("accepts a valid result and names the file", () => {
    const parsed = resultSchema.parse(result);
    expect(resultFileName(parsed)).toBe("fitcore-ergebnis-2026-12-16-0b6f2d4e.json");
  });

  it("rejects invalid results", () => {
    expect(resultSchema.safeParse({ ...result, rpe: 11 }).success).toBe(false);
    expect(resultSchema.safeParse({ ...result, started: "gestern" }).success).toBe(false);
    expect(resultSchema.safeParse({ ...result, items: [{ block: 0, item: 0, swappedTo: 2 }] }).success).toBe(false);
  });
});
