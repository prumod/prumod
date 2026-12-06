/**
 * The connection of a PostgreSQL client tool, read from a postgres:// URL. The tool gets the parts as
 * libpq environment variables, never as its arguments: another user of the machine can read a command
 * line (ps, /proc/<pid>/cmdline), and the password is part of the URL. A URL that does not parse is
 * refused with a message that never quotes it.
 */

export type Connection = {
  /** The database name, which the tool takes as --dbname. */
  readonly database: string;
  /** libpq's variables: PGHOST, PGPORT, PGUSER, PGPASSWORD, and the supported URL parameters. */
  readonly environment: Readonly<Record<string, string>>;
};

/** The URL parameters the backup passes on, each with the libpq variable it sets. */
const parameterVariables = new Map([
  ["sslmode", "PGSSLMODE"],
  ["channel_binding", "PGCHANNELBINDING"],
]);

export function parseConnection(databaseUrl: string): Connection {
  const url = parseUrl(databaseUrl);
  const database = decode(url.pathname.slice(1));

  if (database === "") throw new Error("The connection string names no database.");

  const unsupported = [...url.searchParams.keys()].filter((key) => !parameterVariables.has(key));

  if (unsupported.length > 0)
    throw new Error(
      `The connection string has a parameter the backup does not support: ${unsupported.join(", ")}.`,
    );

  const parameters = [...url.searchParams].flatMap(([key, value]) => {
    const variable = parameterVariables.get(key);

    return variable === undefined ? [] : [[variable, value] as const];
  });

  const parts: ReadonlyArray<readonly [string, string]> = [
    ["PGHOST", url.hostname.replace(/^\[(.*)\]$/, "$1")],
    ["PGPORT", url.port],
    ["PGUSER", decode(url.username)],
    ["PGPASSWORD", decode(url.password)],
    ...parameters,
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

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:")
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
