/**
 * The connection of a PostgreSQL client tool, read from a postgres:// URL. The tool gets the parts as
 * libpq environment variables, never as its arguments: another user of the machine can read a command
 * line (ps, /proc/<pid>/cmdline), and the password is part of the URL. A value that is not a libpq URL,
 * or that the backup does not support, is refused with a message that never quotes any part of it.
 */

/** How long a client waits to connect, in seconds, as libpq's PGCONNECT_TIMEOUT takes it. */
export const connectTimeoutSeconds = 10;

/** The longest one statement may take: the counts and the migrations read or write whole tables. */
const queryTimeoutMs = 5 * 60_000;

/** The settings of a `pg` client on `databaseUrl` that gives up on a server that does not answer. */
export const clientSettings = (databaseUrl: string) => ({
  connectionString: databaseUrl,
  connectionTimeoutMillis: connectTimeoutSeconds * 1_000,
  query_timeout: queryTimeoutMs,
});

export type Connection = {
  /** The database name, which the tool takes as --dbname. */
  readonly database: string;
  /** libpq's variables: PGHOST, PGPORT, PGUSER, PGPASSWORD, and the supported URL parameters. */
  readonly environment: Readonly<Record<string, string>>;
};

type Parameter = {
  /** The libpq variable the parameter sets. */
  readonly variable: string;
  /** The values libpq accepts for the parameter. */
  readonly values: ReadonlySet<string>;
};

/** The URL parameters the backup passes on, each with the libpq variable it sets and its accepted values. */
const parameters: ReadonlyMap<string, Parameter> = new Map([
  [
    "sslmode",
    {
      variable: "PGSSLMODE",
      values: new Set(["disable", "allow", "prefer", "require", "verify-ca", "verify-full"]),
    },
  ],
  [
    "channel_binding",
    { variable: "PGCHANNELBINDING", values: new Set(["disable", "prefer", "require"]) },
  ],
]);

export function parseConnection(databaseUrl: string): Connection {
  const url = parseUrl(databaseUrl);
  const database = decode(url.pathname.slice(1));

  if (database === "") throw new Error("The connection string names no database.");

  const entries = [...url.searchParams];

  if (entries.some(([key]) => !parameters.has(key)))
    throw new Error(
      `The connection string has a parameter the backup does not support; only ${[...parameters.keys()].join(" and ")} are supported.`,
    );

  // Every key is supported here, so the message may name the key. The value is never quoted.
  const invalid = entries.find(([key, value]) => !parameters.get(key)?.values.has(value));

  if (invalid !== undefined)
    throw new Error(
      `The connection string has a value the backup does not accept for ${invalid[0]}.`,
    );

  const parts: ReadonlyArray<readonly [string, string]> = [
    ["PGHOST", url.hostname.replace(/^\[(.*)\]$/, "$1")],
    ["PGPORT", url.port],
    ["PGUSER", decode(url.username)],
    ["PGPASSWORD", decode(url.password)],
    ...entries.flatMap(([key, value]) => {
      const parameter = parameters.get(key);

      return parameter === undefined ? [] : [[parameter.variable, value] as const];
    }),
  ];

  return {
    database,
    environment: Object.fromEntries(parts.filter(([, value]) => value !== "")),
  };
}

function parseUrl(databaseUrl: string): URL {
  let url: URL;

  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("The connection string is not a URL.");
  }

  // The URL parser reads "postgres:name" as a URL whose path is "name"; libpq accepts only the "//" form.
  if (!/^postgres(ql)?:\/\//.test(databaseUrl))
    throw new Error("The connection string must use the postgres:// or postgresql:// scheme.");

  return url;
}

function decode(component: string): string {
  try {
    return decodeURIComponent(component);
  } catch {
    throw new Error("The connection string has a malformed percent-encoding.");
  }
}
