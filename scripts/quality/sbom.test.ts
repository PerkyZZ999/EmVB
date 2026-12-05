import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  buildSbom,
  closure,
  licenceAllowed,
  readLock,
  remixProblem,
  resolveKey,
  type Lock,
} from "./sbom.ts";

const ROOT = join(import.meta.dir, "../..");

describe("supply chain (W-1181)", () => {
  test("licence expressions: OR needs one allowed licence, AND needs all", () => {
    expect(licenceAllowed("MIT")).toBe(true);
    expect(licenceAllowed("(MIT OR GPL-3.0-only)")).toBe(true);
    expect(licenceAllowed("(CC-BY-4.0 AND OFL-1.1 AND MIT)")).toBe(true);
    expect(licenceAllowed("MIT AND GPL-2.0-or-later")).toBe(false);
    expect(licenceAllowed("GPL-3.0-only")).toBe(false);
    expect(licenceAllowed("UNKNOWN")).toBe(false);
    expect(licenceAllowed("LicenseRef-Remix-Icon")).toBe(false);
  });

  test("bun.lock resolution walks up whole package names, scoped ones included", () => {
    const lock: Lock = {
      packages: {
        react: ["react@19.0.0"],
        "@astrojs/react": ["@astrojs/react@7.0.0"],
        "@astrojs/cloudflare": ["@astrojs/cloudflare@14.0.0", "", { dependencies: { react: "*" } }],
        "@astrojs/cloudflare/zod": ["zod@3.0.0"],
        zod: ["zod@4.0.0", "", { dependencies: { "@astrojs/react": "*" } }],
      },
    };
    expect(resolveKey(lock, "@astrojs/cloudflare", "react")).toBe("react");
    expect(resolveKey(lock, "@astrojs/cloudflare", "zod")).toBe("@astrojs/cloudflare/zod");
    expect(resolveKey(lock, "", "zod")).toBe("zod");
    expect([...closure(lock, ["@astrojs/cloudflare"])].toSorted()).toEqual([
      "@astrojs/cloudflare",
      "react",
    ]);
    expect([...closure(lock, ["zod"])].toSorted()).toEqual(["@astrojs/react", "zod"]);
  });

  test("Remix Icon must stay below 4.9 (D-052)", () => {
    expect(remixProblem({ packages: { remixicon: ["remixicon@4.8.0"] } })).toBeUndefined();
    for (const v of ["4.9.0", "4.10.1", "5.0.0"])
      expect(remixProblem({ packages: { remixicon: [`remixicon@${v}`] } })).toContain("D-052");
  });

  test("the SBOM of this checkout: runtime, bundled and dev packages, licences on the allowlist", () => {
    const lock = readLock(ROOT);
    const { sbom, problems } = buildSbom(lock, ROOT, [
      { name: "@perkyzz/emvb", version: "0.0.0-test", file: "x.tgz", sha512: "ab" },
    ]);
    expect(problems).toEqual([]);
    expect(sbom.bomFormat).toBe("CycloneDX");
    const role = (name: string) =>
      sbom.components
        .filter((c) => c.name === name)
        .map((c) => c.properties.find((p) => p.name === "emvb:role")?.value);
    expect(role("zod")).toContain("runtime");
    expect(role("photocn")).toEqual(["runtime"]);
    expect(role("fflate")).toEqual(["runtime"]);
    expect(role("remixicon")).toEqual(["bundled"]);
    expect(role("typescript")).toEqual(["dev"]);
    expect(role("@perkyzz/emvb")).toEqual(["published"]);
    const zod = sbom.components.find((c) => c.name === "zod" && c.scope === "required");
    expect(zod?.purl).toMatch(/^pkg:npm\/zod@\d/);
    expect(zod?.hashes?.[0]?.content).toMatch(/^[0-9a-f]{128}$/);
    expect(sbom.components.find((c) => c.name === "@tabler/icons")?.purl).toMatch(
      /^pkg:npm\/%40tabler\/icons@/,
    );
  });
});
