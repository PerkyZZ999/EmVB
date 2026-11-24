/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// Astro components can't be rendered by `bun test` (it imports .astro files as path strings,
// VALIDATION.md S0-11), so they are tested with Vitest and the Astro container API.
// Bun lacks the child IPC channel unref used by Vitest's forks pool.
export default getViteConfig(
  { test: { include: ["test/astro/**/*.vitest.ts"], environment: "node", pool: "threads" } },
  { configFile: false, logLevel: "error", devToolbar: { enabled: false } },
);
