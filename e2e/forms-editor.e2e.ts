import { expect, test } from "@playwright/test";
import { api } from "./support/api.ts";
import { ROLES, setDevRole } from "./support/roles.ts";

test.describe.configure({ mode: "serial" });

// W-1139: the Form element's picker reads EmDash Forms' list. With the Forms versions EmVB pairs
// with each EmDash (0.2.12+), an Editor may read it, so Editors pick a form instead of typing its id.
test("an Editor can read the forms list the Form picker uses (W-1139)", async ({
  request,
}, testInfo) => {
  setDevRole(testInfo.project.name, ROLES.editor);
  try {
    const { status, json } = await api(
      request,
      "GET",
      "/_emdash/api/plugins/emdash-forms/forms/list",
    );
    expect(status).toBe(200);
    expect(json?.["success"]).toBe(true);
  } finally {
    setDevRole(testInfo.project.name, ROLES.admin);
  }
});
