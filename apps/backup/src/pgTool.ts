import { spawn } from "node:child_process";

export type ToolOptions = {
  readonly environment?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly withholdMessage?: boolean;
};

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
