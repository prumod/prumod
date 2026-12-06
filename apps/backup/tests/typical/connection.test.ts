import { describe, expect, test } from "vitest";
import { parseConnection } from "../../src/connection";
import { runTool } from "../../src/pgTool";

async function errorMessageOf<T>(run: () => T): Promise<string> {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }

  throw new Error("Expected the call to throw.");
}

describe("#270 connection to the PostgreSQL client tools", () => {
  test("gives the tools the URL's parts as libpq variables, with the password decoded", () => {
    expect(
      parseConnection(
        "postgresql://cairn_backup:p%40ss%2Fword@ep-quiet.eu-central-1.aws.neon.tech:5432/cairn?sslmode=require&channel_binding=require",
      ),
    ).toEqual({
      database: "cairn",
      environment: {
        PGHOST: "ep-quiet.eu-central-1.aws.neon.tech",
        PGPORT: "5432",
        PGUSER: "cairn_backup",
        PGPASSWORD: "p@ss/word",
        PGSSLMODE: "require",
        PGCHANNELBINDING: "require",
      },
    });
  });

  test("leaves out the port and the password when the URL has none", () => {
    expect(parseConnection("postgresql://postgres@127.0.0.1/postgres")).toEqual({
      database: "postgres",
      environment: { PGHOST: "127.0.0.1", PGUSER: "postgres" },
    });
  });

  test("refuses a string that is not a URL, without quoting it", async () => {
    const message = await errorMessageOf(() =>
      parseConnection("not a valid://MY_SUPER_SECRET_PW_123"),
    );

    expect(message).not.toContain("MY_SUPER_SECRET");
  });

  test("refuses another scheme, without quoting the string", async () => {
    const message = await errorMessageOf(() => parseConnection("mysql://u:MY_SECRET_PW@h/db"));

    expect(message).toMatch(/postgres/);
    expect(message).not.toContain("MY_SECRET_PW");
  });

  test("refuses a parameter the backup does not support, by its name only", async () => {
    const message = await errorMessageOf(() =>
      parseConnection("postgresql://u:SECRET_ONE@h/db?password=SECRET_TWO"),
    );

    expect(message).toContain("password");
    expect(message).not.toContain("SECRET_ONE");
    expect(message).not.toContain("SECRET_TWO");
  });

  test("refuses a URL that names no database", async () => {
    await expect(
      errorMessageOf(() => parseConnection("postgresql://u:p@host:5432/")),
    ).resolves.toMatch(/database/);
  });

  test("gives a tool the password in its environment, and never in its arguments", async () => {
    const output = await runTool(
      process.execPath,
      ["-e", "process.stdout.write(process.env.PGPASSWORD ?? '')"],
      { environment: { PGPASSWORD: "from-the-environment" } },
    );

    expect(output).toBe("from-the-environment");
  });

  test("reports a failing tool by its name and status, without its environment", async () => {
    const message = await errorMessageOf(() =>
      runTool(process.execPath, ["-e", "console.error('refused'); process.exit(3)"], {
        environment: { PGPASSWORD: "SECRET-VALUE" },
      }),
    );

    expect(message).toMatch(/exited with 3: refused/);
    expect(message).not.toContain("SECRET-VALUE");
  });
});
