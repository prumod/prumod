import { spawn } from "node:child_process";
import { connectTimeoutSeconds } from "./connection";

/** The longest a tool may run: the daily job has 45 minutes for the dump and its restore check. */
const toolTimeoutMs = 15 * 60_000;

export type ToolOptions = {
  /** The tool's connection variables, such as libpq's PGHOST and PGPASSWORD, from parseConnection. */
  readonly environment?: Readonly<Record<string, string>>;
  /** The folder the tool runs in; the process's own folder by default. */
  readonly cwd?: string;
};

/**
 * Runs a PostgreSQL client tool and returns its standard output. A failure throws the tool's name and
 * its standard error, never its arguments or its environment: the connection is in the environment.
 * The tool's environment is this process's, without its PG* variables, plus the given connection, so
 * a variable exported in the operator's shell cannot change the database the URL names. A tool still
 * running after 15 minutes is killed, which fails it.
 */
export function runTool(tool: string, args: string[], options: ToolOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, {
      cwd: options.cwd,
      env: {
        ...withoutPostgresVariables(process.env),
        PGCONNECT_TIMEOUT: String(connectTimeoutSeconds),
        ...options.environment,
      },
      timeout: toolTimeoutMs,
      killSignal: "SIGKILL",
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdout: string[] = [];
    const stderr: string[] = [];

    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk.toString("utf8")));
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code === 0) resolve(stdout.join(""));
      else reject(new Error(`${tool} exited with ${code ?? signal}: ${stderr.join("").trim()}`));
    });
  });
}

function withoutPostgresVariables(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment).filter(([key]) => !key.startsWith("PG")));
}
