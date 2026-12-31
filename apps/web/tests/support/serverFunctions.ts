import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { guestIdentities } from "@prumod/auth";
import { sql } from "drizzle-orm";
import { ownClientAddress } from "./clientAddress.js";
import type { TestApplication } from "./testSupport.js";

export type GuestRole = keyof typeof guestIdentities;

const sourceRoot = fileURLToPath(new URL("../../src/", import.meta.url));

let ids: ReadonlyMap<string, string> | undefined;

export function serverFunctionId(functionName: string) {
  ids ??= new Map(
    [
      ...readFileSync(
        fileURLToPath(new URL("../../dist/server/server.js", import.meta.url)),
        "utf8",
      ).matchAll(/"([0-9a-f]{64})": \{\s*functionName: "(\w+)_createServerFn_handler"/g),
    ].map((found) => [found[2]!, found[1]!] as const),
  );

  const id = ids.get(functionName);

  if (id === undefined) throw new Error(`The build has no server function «${functionName}».`);

  return id;
}

export function postServerFunctionNames() {
  const controllers = readdirSync(sourceRoot, { recursive: true, encoding: "utf8" }).filter(
    (path) => path.endsWith(".controller.ts"),
  );

  return controllers.flatMap((path) =>
    [
      ...readFileSync(join(sourceRoot, path), "utf8").matchAll(
        /export const (\w+) = createServerFn\(\{ method: "POST" \}\)/g,
      ),
    ].map((found) => found[1]!),
  );
}

export type ServerFunctionPayload =
  | null
  | boolean
  | number
  | string
  | readonly ServerFunctionPayload[]
  | { readonly [key: string]: ServerFunctionPayload };

type SerovalNode =
  | { readonly t: 0; readonly s: number }
  | { readonly t: 1; readonly s: string }
  | { readonly t: 2; readonly s: 0 | 1 | 2 | 3 }
  | { readonly t: 9; readonly i: number; readonly a: readonly SerovalNode[]; readonly o: 0 }
  | {
      readonly t: 10;
      readonly i: number;
      readonly p: { readonly k: readonly string[]; readonly v: readonly SerovalNode[] };
      readonly o: 0;
    };

function encodeSeroval(value: ServerFunctionPayload, nextId: () => number): SerovalNode {
  if (value === null) return { t: 2, s: 0 };

  if (value === true) return { t: 2, s: 2 };

  if (value === false) return { t: 2, s: 3 };

  if (Number.isFinite(value)) return { t: 0, s: Number(value) };

  if (Array.isArray(value)) {
    return { t: 9, i: nextId(), a: value.map((item) => encodeSeroval(item, nextId)), o: 0 };
  }

  if (value instanceof Object) {
    const entries = Object.entries(value);
    const id = nextId();

    return {
      t: 10,
      i: id,
      p: {
        k: entries.map(([key]) => key),
        v: entries.map(([, item]) => encodeSeroval(item, nextId)),
      },
      o: 0,
    };
  }

  return { t: 1, s: String(value) };
}

export function payloadOf(data: ServerFunctionPayload) {
  let id = 0;

  return JSON.stringify({
    t: encodeSeroval({ data }, () => id++),
    f: 127,
    m: [],
  });
}

export function postServerFunction(
  application: TestApplication,
  functionName: string,
  options: {
    cookie?: string;
    data?: ServerFunctionPayload;
    clientAddress?: ReturnType<typeof ownClientAddress>;
  } = {},
) {
  const headers = new Headers({
    origin: application.origin,
    "x-tsr-serverFn": "true",
    ...options.clientAddress,
  });

  if (options.cookie) headers.set("cookie", options.cookie);

  if (options.data !== undefined) headers.set("content-type", "application/json");

  return fetch(application.origin + "/_serverFn/" + serverFunctionId(functionName), {
    method: "POST",
    headers,
    body: options.data !== undefined ? payloadOf(options.data) : null,
  });
}

export function getServerFunction(
  application: TestApplication,
  functionName: string,
  options: { cookie?: string; data?: ServerFunctionPayload } = {},
) {
  const headers = new Headers({ origin: application.origin, "x-tsr-serverFn": "true" });

  if (options.cookie) headers.set("cookie", options.cookie);

  const query =
    options.data !== undefined ? `?payload=${encodeURIComponent(payloadOf(options.data))}` : "";

  return fetch(application.origin + "/_serverFn/" + serverFunctionId(functionName) + query, {
    headers,
  });
}

export async function signInAsGuest(application: TestApplication, role: GuestRole) {
  const response = await postServerFunction(application, "signInAsGuest", {
    data: { role },
    clientAddress: ownClientAddress(),
  });

  const cookie = response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0]!)
    .join("; ");

  return { response, cookie };
}

export async function sessionEmail(application: TestApplication, cookie: string) {
  const response = await application.request("/api/auth/get-session", cookie);
  // SAFETY: better-auth's get-session answers null or a session with its user; each field read
  const session = (await response.json()) as { user?: { email?: string } } | null;

  return session?.user?.email;
}

export async function accessOf(application: TestApplication, email: string) {
  const { rows } = await application.db.execute<{ status: string; administrator: boolean }>(sql`
    SELECT user_access.status, user_access.administrator
    FROM user_access JOIN "user" ON "user".id = user_access.user_id
    WHERE "user".email = ${email}`);

  return rows[0];
}

export async function guestsAndSessions(application: TestApplication) {
  const { rows } = await application.db.execute(sql`
    SELECT 1 FROM "user" WHERE email LIKE '%@prumod.invalid'
    UNION ALL SELECT 1 FROM session`);

  return rows.length;
}
