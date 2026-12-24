import { spawn } from "node:child_process";

export type ToolOptions = {
  /** The tool's connection variables, such as libpq's PGHOST and PGPASSWORD, from parseConnection. */
  readonly environment?: Readonly<Record<string, string>>;
  /** The folder the tool runs in; the process's own folder by default. */
  readonly cwd?: string;
  /** Leaves the tool's own message out of the error, for a tool whose messages can quote a row. */
  readonly withholdMessage?: boolean;
};

/**
 * Runs a PostgreSQL client tool and returns its standard output. A failure throws the tool's name and
 * its standard error, never its arguments or its environment: the connection is in the environment.
 * The tool's environment is this process's, without its PG* variables, plus the given connection, so
 * a variable exported in the operator's shell cannot change the database the URL names.
 */
export function runTool(tool: string, args: string[], options: ToolOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, {
      cwd: options.cwd,
      env: { ...withoutPostgresVariables(process.env), ...options.environment },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdout: string[] = [];
    const stderr: string[] = [];

    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk.toString("utf8")));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout.join(""));
      else if (options.withholdMessage === true)
        reject(
          new Error(`${tool} exited with ${code}. Its message is withheld: it can quote a row.`),
        );
      else reject(new Error(`${tool} exited with ${code}: ${stderr.join("").trim()}`));
    });
  });
}

function withoutPostgresVariables(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment).filter(([key]) => !key.startsWith("PG")));
}
