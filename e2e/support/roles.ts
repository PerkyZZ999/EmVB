import { DatabaseSync } from "node:sqlite";
import type { BrowserContext } from "@playwright/test";
import { api } from "./api.ts";
import { demoDatabase } from "./demo-data.ts";

/** The dev bypass always signs in this user (EmDash `auth/dev-bypass.ts`). */
const DEV_USER_EMAIL = "dev@emdash.local";

export const ROLES = {
  subscriber: 10,
  contributor: 20,
  author: 30,
  editor: 40,
  admin: 50,
} as const;

/**
 * Changes the signed-in dev user's role in the demo database. EmDash reads the role on every
 * request, and its users API refuses to change your own role, so the database is the only way.
 */
export function setDevRole(platform: string, role: number) {
  const db = new DatabaseSync(demoDatabase(platform));
  try {
    const result = db
      .prepare("UPDATE users SET role = ? WHERE email = ?")
      .run(role, DEV_USER_EMAIL);
    if (result.changes !== 1) throw new Error(`Dev user ${DEV_USER_EMAIL} not found`);
  } finally {
    db.close();
  }
}

/** Create a distinct authenticated session through EmDash's development sign-in route. */
export async function signInSecondDevUser(
  context: BrowserContext,
  platform: string,
  suffix: string,
) {
  const db = new DatabaseSync(demoDatabase(platform));
  const parked = `dev+${suffix}@emdash.local`;
  const second = `second+${suffix}@emdash.local`;
  const setEmail = db.prepare("UPDATE users SET email = ? WHERE email = ?");
  try {
    if (setEmail.run(parked, DEV_USER_EMAIL).changes !== 1)
      throw new Error("The primary development user is missing.");
    try {
      const { status } = await api(context.request, "GET", "/_emdash/api/auth/dev-bypass");
      if (status !== 200) throw new Error(`Second development sign-in returned ${status}.`);
    } finally {
      setEmail.run(second, DEV_USER_EMAIL);
      setEmail.run(DEV_USER_EMAIL, parked);
    }
  } finally {
    db.close();
  }
}
