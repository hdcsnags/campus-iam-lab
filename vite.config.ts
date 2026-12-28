import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'";
/** GitHub Pages cannot send headers, so the policy ships as a meta tag. Dev is exempt: Vite injects inline styles. */
const csp: Plugin = {
  name: "lab-csp", apply: "build",
  transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }],
};

export default defineConfig({
  // Relative asset paths work from any repository subpath. Override with BASE_PATH if needed.
  base: process.env.BASE_PATH ?? "./",
  plugins: [react(), csp],
  build: { modulePreload: { polyfill: false }, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  test: { include: ["tests/{unit,integration}/**/*.test.ts"], environment: "node", testTimeout: 20_000 },
});
