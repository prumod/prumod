import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { guestIdentities } from "@prumod/auth";
import { sql } from "drizzle-orm";
import { ownClientAddress } from "./clientAddress.js";
import type { TestApplication } from "./testSupport.js";

// Calls the compiled server functions over HTTP, as the browser's server-function client does.
// Run `bun run build` first: the ids come from the table the build writes into server.js.

export type GuestRole = keyof typeof guestIdentities;

const sourceRoot = fileURLToPath(new URL("../../src/", import.meta.url));

let ids: ReadonlyMap<string, string> | undefined;

/** The id of the compiled server function, from the table the build writes into server.js. */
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

/** The names of every POST server function in the source: the application's writes. */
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

// The body the browser's server-function client sends for `{ data }` when `data` is a flat object
// of strings: seroval's JSON of two plain objects and their strings.
function payloadOf(data: Readonly<Record<string, string>>) {
  return JSON.stringify({
    t: {
      t: 10,
      i: 0,
      p: {
        k: ["data"],
        v: [
          {
            t: 10,
            i: 1,
            p: { k: Object.keys(data), v: Object.values(data).map((s) => ({ t: 1, s })) },
            o: 0,
          },
        ],
      },
      o: 0,
    },
    f: 127,
    m: [],
  });
}

/**
 * Posts to the compiled server function from the application's own origin, with the session
 * cookie. Without `data` the request has no body, as a call without data has none. Without
 * `clientAddress` the request counts towards the limits all such callers share.
 */
export function postServerFunction(
  application: TestApplication,
  functionName: string,
  options: {
    cookie?: string;
    data?: Readonly<Record<string, string>> | undefined;
    clientAddress?: ReturnType<typeof ownClientAddress>;
  } = {},
) {
  const headers = new Headers({
    origin: application.origin,
    "x-tsr-serverFn": "true",
    ...options.clientAddress,
  });

  if (options.cookie) headers.set("cookie", options.cookie);

  if (options.data) headers.set("content-type", "application/json");

  return fetch(application.origin + "/_serverFn/" + serverFunctionId(functionName), {
    method: "POST",
    headers,
    body: options.data ? payloadOf(options.data) : null,
  });
}

/**
 * Calls the compiled GET server function, without input, with the session cookie, as a fetch from
 * the application's own page does (Start refuses a server-function call from another origin).
 */
export function getServerFunction(
  application: TestApplication,
  functionName: string,
  options: { cookie?: string } = {},
) {
  const headers = new Headers({ origin: application.origin, "x-tsr-serverFn": "true" });

  if (options.cookie) headers.set("cookie", options.cookie);

  return fetch(application.origin + "/_serverFn/" + serverFunctionId(functionName), { headers });
}

/** Signs in as the guest the way the browser's «Entrar como convidado» does, as a client of its own. */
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

/** The e-mail of the session's person, or undefined without a session. */
export async function sessionEmail(application: TestApplication, cookie: string) {
  const response = await application.request("/api/auth/get-session", cookie);
  // SAFETY: better-auth's get-session answers null or a session with its user; each field read
  // below is optional, so another shape reads as no session.
  const session = (await response.json()) as { user?: { email?: string } } | null;

  return session?.user?.email;
}

/** The access of the person with that e-mail, as stored. */
export async function accessOf(application: TestApplication, email: string) {
  const { rows } = await application.db.execute<{ status: string; administrator: boolean }>(sql`
    SELECT user_access.status, user_access.administrator
    FROM user_access JOIN "user" ON "user".id = user_access.user_id
    WHERE "user".email = ${email}`);

  return rows[0];
}

/** Whether any guest person or any session exists: a refused sign-in leaves neither. */
export async function guestsAndSessions(application: TestApplication) {
  const { rows } = await application.db.execute(sql`
    SELECT 1 FROM "user" WHERE email LIKE '%@prumod.invalid'
    UNION ALL SELECT 1 FROM session`);

  return rows.length;
}
