import { spawnSync } from "node:child_process";

/**
 * W-1172: removes the browsers' container after a `playwright.browsers.config.ts` run. Playwright
 * stops the `podman run` client, but the container itself can outlive it and keep the port.
 */
export default function removeBrowsersContainer() {
  if (process.env["EMVB_BROWSERS_LOCAL"] === "1" || process.env["EMVB_PW_SERVER_REUSE"] === "1")
    return;
  const port = process.env["EMVB_PW_SERVER_PORT"] ?? "3555";
  // Playwright runs teardown on Node.
  spawnSync("podman", ["rm", "-f", "-t", "2", `emvb-browsers-${port}`], { stdio: "ignore" });
}
