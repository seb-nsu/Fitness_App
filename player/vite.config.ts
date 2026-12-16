import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Strict Content Security Policy, set as <meta> because GitHub Pages cannot send headers.
// Only own files; no inline scripts or styles, no network, no eval, no HTML sinks (Trusted Types).
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types fitcore-sw",
].join("; ");

function csp(): Plugin {
  return {
    name: "fitcore-csp",
    apply: "build", // the dev server injects inline scripts for hot reload
    transformIndexHtml: (html) =>
      html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

function serviceWorker(): Plugin {
  let outDir = "";
  return {
    name: "fitcore-service-worker",
    apply: "build",
    configResolved: (config) => {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = listFiles(outDir)
        .map((f) => relative(outDir, f).split(sep).join("/"))
        .filter((f) => f !== "sw.js")
        .sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest("hex").slice(0, 12);
      const assets = ["./", ...files.map((f) => `./${f}`)];
      const template = readFileSync(resolve(import.meta.dirname, "sw.template.js"), "utf8");
      writeFileSync(
        join(outDir, "sw.js"),
        template.replace("__VERSION__", version).replace("__ASSETS__", JSON.stringify(assets, null, 2)),
      );
      this.info?.(`sw.js: ${assets.length} Dateien, Version ${version}`);
    },
  };
}

export default defineConfig({
  base: "./", // works at https://<user>.github.io/<repo>/ and any other path
  plugins: [react(), csp(), serviceWorker()],
  build: { target: "safari18", sourcemap: false },
  test: { include: ["test/**/*.test.ts"] },
});
