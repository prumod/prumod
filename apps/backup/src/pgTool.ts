import { spawn } from "node:child_process";

export type ToolOptions = {
  /** Variables the tool adds to the environment, such as libpq's connection variables. */
  readonly environment?: Readonly<Record<string, string>>;
  /** The folder the tool runs in; the process's own folder by default. */
  readonly cwd?: string;
};

/**
 * Runs a PostgreSQL client tool and returns its standard output. A failure throws the tool's name and
 * its standard error, never its arguments or its environment: the connection is in the environment.
 */
export function runTool(tool: string, args: string[], options: ToolOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.environment },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdout: string[] = [];
    const stderr: string[] = [];

    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk.toString("utf8")));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout.join(""));
      else reject(new Error(`${tool} exited with ${code}: ${stderr.join("").trim()}`));
    });
  });
}
