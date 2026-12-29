import { packCompact, unpackCompact } from "./compact.ts";
import { PackageError } from "./package-error.ts";
import { packageSchema, type Package } from "./schema.ts";

export { PackageError };

/** Upper limit for the package as JSON (uncompressed). Also caps decompression (zip bombs). */
export const MAX_PACKAGE_BYTES = 64 * 1024;
/** Upper limit for the base64url text in the link. Base64 of 64 KB is about 87,400 characters. */
export const MAX_ENCODED_CHARS = Math.ceil((MAX_PACKAGE_BYTES * 4) / 3) + 4;
/** Name of the hash parameter: https://<player>/#p=<data> */
export const HASH_KEY = "p";
/**
 * Marks link format 2 (compact.ts): "2.<data>". Without a mark the data is format 1, plain JSON.
 * The dot is no base64url character, so the two can never be confused.
 */
export const COMPACT_MARK = "2.";


// ---------- base64url ----------

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) LOOKUP[ALPHABET.charCodeAt(i)] = i;

export function toBase64Url(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out += ALPHABET[n >> 18]! + ALPHABET[(n >> 12) & 63]! + ALPHABET[(n >> 6) & 63]! + ALPHABET[n & 63]!;
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i]! << 16;
    out += ALPHABET[n >> 18]! + ALPHABET[(n >> 12) & 63]!;
  } else if (rest === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out += ALPHABET[n >> 18]! + ALPHABET[(n >> 12) & 63]! + ALPHABET[(n >> 6) & 63]!;
  }
  return out;
}

export function fromBase64Url(text: string): Uint8Array {
  if (text.length % 4 === 1) throw new PackageError("bad-encoding", "Ungültige Länge");
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let pos = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const value = code < 128 ? LOOKUP[code]! : -1;
    if (value < 0) throw new PackageError("bad-encoding", `Ungültiges Zeichen an Position ${i}`);
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[pos++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, pos);
}

// ---------- deflate-raw (CompressionStream: Safari ≥ 16.4, Chrome, Node ≥ 18) ----------

async function readAll(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new PackageError("too-large", `Paket größer als ${limit} Bytes`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function streamOf(bytes: Uint8Array): ReadableStream<BufferSource> {
  return new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(new Uint8Array(bytes));
      controller.close();
    },
  });
}

export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  return readAll(streamOf(bytes).pipeThrough(new CompressionStream("deflate-raw")), Number.MAX_SAFE_INTEGER);
}

export async function inflateRaw(bytes: Uint8Array, limit = MAX_PACKAGE_BYTES): Promise<Uint8Array> {
  try {
    return await readAll(streamOf(bytes).pipeThrough(new DecompressionStream("deflate-raw")), limit);
  } catch (e) {
    if (e instanceof PackageError) throw e;
    throw new PackageError("bad-compression", "Daten lassen sich nicht entpacken");
  }
}

// ---------- package ----------

function checkJsonSize(pkg: Package): void {
  const size = new TextEncoder().encode(JSON.stringify(pkg)).byteLength;
  if (size > MAX_PACKAGE_BYTES) throw new PackageError("too-large", `Paket hat ${size} Bytes, erlaubt sind ${MAX_PACKAGE_BYTES}`);
}

/** Validates and encodes a package: compact bytes → deflate-raw → base64url, with the format mark in front. */
export async function encodePackage(pkg: Package): Promise<string> {
  const parsed = validatePackage(pkg);
  checkJsonSize(parsed);
  return COMPACT_MARK + toBase64Url(await deflateRaw(packCompact(parsed)));
}

/** Decodes untrusted link data of both formats. Throws PackageError on every kind of problem. */
export async function decodePackage(encoded: string): Promise<Package> {
  const text = encoded.trim();
  if (text.length === 0) throw new PackageError("bad-encoding", "Keine Paketdaten");
  if (text.length > MAX_ENCODED_CHARS) throw new PackageError("too-large", "Link ist zu lang");
  if (text.startsWith(COMPACT_MARK)) {
    const pkg = validatePackage(unpackCompact(await inflateRaw(fromBase64Url(text.slice(COMPACT_MARK.length)))));
    checkJsonSize(pkg); // exercise numbers unpack to much longer texts
    return pkg;
  }
  const json = await inflateRaw(fromBase64Url(text));
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json));
  } catch {
    throw new PackageError("bad-json", "Paket ist kein gültiges JSON");
  }
  return validatePackage(data);
}

export function validatePackage(data: unknown): Package {
  const result = packageSchema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.slice(0, 10).map((i) => `${i.path.join(".") || "(Paket)"}: ${i.message}`);
    throw new PackageError("invalid", "Paket entspricht nicht dem Format", details);
  }
  return result.data;
}

/** Builds the player link. baseUrl is the player address, e.g. https://seb-nsu.github.io/fitcore-player/ */
export async function buildLink(baseUrl: string, pkg: Package): Promise<string> {
  const url = new URL(baseUrl);
  url.hash = "";
  return `${url.toString()}#${HASH_KEY}=${await encodePackage(pkg)}`;
}

/**
 * Extracts the package data from a hash ("#p=…"), a full link or the bare data.
 * Returns null if nothing looks like package data.
 */
export function extractPackageData(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const hashIndex = text.indexOf("#");
  const fragment = hashIndex >= 0 ? text.slice(hashIndex + 1) : text;
  const params = new URLSearchParams(fragment);
  const value = params.get(HASH_KEY);
  if (value) return value;
  if (hashIndex < 0 && /^(2\.)?[A-Za-z0-9_-]+$/.test(text)) return text;
  return null;
}
