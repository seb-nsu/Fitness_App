// Creates the player link and a QR code (PNG) from a package file and prints the measurements.
//
//   pnpm make-link                                   # examples/paket-arbeit.json
//   pnpm make-link -- --in pfad/paket.json --base https://seb-nsu.github.io/fitcore/ --out examples/out
//
// Runs with Node ≥ 22.18 (TypeScript is stripped natively, no build step).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import QRCode from "qrcode";
import { PackageError, buildLink, validatePackage } from "../shared/src/index.ts";

const root = resolve(import.meta.dirname, "..");
const { values } = parseArgs({
  // pnpm passes a leading "--" through to the script
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    in: { type: "string", default: "examples/paket-arbeit.json" },
    base: { type: "string", default: process.env.FITCORE_PLAYER_URL ?? "https://seb-nsu.github.io/fitcore/" },
    out: { type: "string", default: "examples/out" },
  },
});

const inPath = resolve(root, values.in!);
const outDir = resolve(root, values.out!);
const name = basename(inPath, ".json");

let link: string;
try {
  const pkg = validatePackage(JSON.parse(readFileSync(inPath, "utf8")));
  link = await buildLink(values.base!, pkg);
} catch (e) {
  if (e instanceof PackageError) {
    console.error(`Paket ungültig: ${e.message}`);
    for (const d of e.details ?? []) console.error(`  ${d}`);
    process.exit(1);
  }
  throw e;
}

mkdirSync(outDir, { recursive: true });
const linkFile = resolve(outDir, `${name}.link.txt`);
writeFileSync(linkFile, `${link}\n`);

const json = readFileSync(inPath, "utf8");
const data = link.slice(link.indexOf("#p=") + 3);
console.log(`Paket:         ${values.in}`);
console.log(`JSON (minif.): ${new TextEncoder().encode(JSON.stringify(JSON.parse(json))).length} Bytes`);
console.log(`Paketdaten:    ${data.length} Zeichen (deflate-raw + base64url)`);
console.log(`Link:          ${link.length} Zeichen → ${linkFile}`);

// QR: byte mode. Version 40 holds at most 2953 bytes (L), 2331 (M), 1663 (Q), 1273 (H).
let qrWritten = false;
for (const level of ["M", "L"] as const) {
  try {
    const qr = QRCode.create(link, { errorCorrectionLevel: level });
    const modules = qr.modules.size;
    const png = resolve(outDir, `${name}.qr-${level}.png`);
    await QRCode.toFile(png, link, { errorCorrectionLevel: level, margin: 4, scale: 4 });
    console.log(`QR (${level}):        Version ${qr.version} (${modules}×${modules} Module) → ${png}`);
    if (qr.version > 25) console.log(`               Hinweis: ab etwa Version 25 wird das Scannen vom Bildschirm unzuverlässig.`);
    qrWritten = true;
  } catch (e) {
    console.log(`QR (${level}):        passt nicht (${e instanceof Error ? e.message : String(e)})`);
  }
}
if (!qrWritten) console.log("Kein QR-Code möglich: nur den Link verwenden.");
