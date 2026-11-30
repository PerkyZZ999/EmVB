import node from "@astrojs/node";
import react from "@astrojs/react";
import { defineConfig } from "astro/config";
import { formsPlugin } from "@emdash-cms/plugin-forms";
import { emvb } from "@perkyzz/emvb";
import bulma from "@perkyzz/emvb-kit-bulma";
import carbon from "@perkyzz/emvb-kit-carbon";
import hello from "emvb-ext-hello";
import pure from "@perkyzz/emvb-kit-pure";
import spectrum from "@perkyzz/emvb-kit-spectrum";
import uikit from "@perkyzz/emvb-kit-uikit";
import emdash, { local } from "emdash/astro";
import { sqlite } from "emdash/db";
import { join } from "node:path";

/** W-1035: e2e runs give the demo a fresh data folder of its own; by default it keeps ./data.db. */
const data = process.env["EMVB_DEMO_DATA"];
/**
 * W-1096: `bun run e2e:full` runs several dev servers of this demo at once; each keeps its own Vite
 * cache, so one re-optimizing its dependencies never pulls files from under another.
 */
const viteCache = process.env["EMVB_VITE_CACHE"];

export default defineConfig({
  output: "server",
  adapter: node({
    mode: "standalone",
  }),
  image: {
    layout: "constrained",
    responsiveStyles: true,
    // W-915: EmVB library Images get a srcset through Astro's image service.
    remotePatterns: [
      { protocol: "http", hostname: "127.0.0.1" },
      { protocol: "http", hostname: "localhost" },
    ],
  },
  integrations: [
    react(),
    emdash({
      // W-929: EmDash's MCP endpoint, so e2e can drive the EmVB tools with the bridge's client.
      mcp: true,
      database: sqlite({ url: `file:${data ? join(data, "data.db") : "./data.db"}` }),
      storage: local({
        directory: data ? join(data, "uploads") : "./uploads",
        baseUrl: "/_emdash/api/media/file",
      }),
      plugins: [
        formsPlugin(),
        emvb({
          canvasStyles: ["/site.css"],
          canvasCollections: ["pages"],
          extensions: [bulma, carbon, hello, pure, spectrum, uikit],
          // The e2e sends Cloudflare's country header to this local server (S-10, W-999).
          trustGeoHeaders: true,
          // W-1092: the returning-visitor cookie waits for this consent cookie (e2e sets it).
          visitorCookie: "consent",
          visitorCookieConsent: { cookie: "emvb_demo_consent" },
        }),
      ],
    }),
  ],
  // W-935 (D-068): English at /, French at /fr/. prefixDefaultLocale stays false: EmDash's admin
  // breaks when the default locale is prefixed.
  i18n: {
    defaultLocale: "en",
    locales: ["en", "fr"],
    routing: { prefixDefaultLocale: false },
  },
  devToolbar: { enabled: false },
  vite: {
    ...(viteCache ? { cacheDir: viteCache } : {}),
    // W-1096: the image editor (photocn, a dependency of EmVB's) and the forms runtime load
    // lazily. Pre-bundled when the dev server starts, so a fresh server (a new e2e run, worktree
    // or CI job) doesn't reload the page mid-test the first time one of them appears.
    optimizeDeps: {
      include: [
        "@perkyzz/emvb > photocn",
        "@perkyzz/emvb > photocn/dom",
        "@perkyzz/emvb > photocn/react",
        "@emdash-cms/plugin-forms/client",
      ],
    },
  },
});
