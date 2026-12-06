import { spawn } from "node:child_process";

/**
 * Runs a PostgreSQL client tool and returns its standard output. A failure throws the tool's name and
 * its standard error, never its arguments: a connection string is among them.
 */
export function runTool(tool: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, { stdio: ["ignore", "pipe", "pipe"] });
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
