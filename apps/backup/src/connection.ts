export const connectTimeoutSeconds = 10;

const queryTimeoutMs = 5 * 60_000;

export const clientSettings = (databaseUrl: string) => ({
  connectionString: databaseUrl,
  connectionTimeoutMillis: connectTimeoutSeconds * 1_000,
  query_timeout: queryTimeoutMs,
});

export type Connection = {
  readonly database: string;
  readonly environment: Readonly<Record<string, string>>;
};

type Parameter = {
  readonly variable: string;
  readonly values: ReadonlySet<string>;
};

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
