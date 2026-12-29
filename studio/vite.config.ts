import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The studio runs only on this computer (localhost). Same strict policy as the player:
// own files only, no network, no eval, no HTML sinks.
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
].join("; ");

function csp(): Plugin {
  return {
    name: "fitcore-csp",
    apply: "build", // the dev server injects inline scripts for hot reload
    transformIndexHtml: (html) =>
      html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), csp()],
  build: {
    target: "chrome120",
    sourcemap: false,
    // Small SVGs would become data: URLs, which the policy above blocks.
    assetsInlineLimit: (file) => (file.endsWith(".svg") ? false : undefined),
  },
  // Fixed port: Edge stores folder permissions per origin, a changing port would ask again.
  server: { port: 5180, strictPort: true, host: "localhost" },
  preview: { port: 5180, strictPort: true, host: "localhost" },
  test: { include: ["test/**/*.test.ts"] },
});
