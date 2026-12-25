import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "emvb-demo",
    compatibilityDate: "2026-02-24",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "./src/worker.ts",
    // General maintenance cron trigger
    triggers: [triggers.scheduled({ schedule: "* * * * *" })],
    env: {
      DB: bindings.d1({ name: "emvb-demo" }),
      MEDIA: bindings.r2({ name: "emvb-demo-media" }),
      // Sandboxed plugins require Worker Loader, available on Workers paid plans. Uncomment to enable:
      // LOADER: bindings.workerLoader(),
    },
  },
});
