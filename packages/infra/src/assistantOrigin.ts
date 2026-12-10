/**
 * The assistant origin's Cloudflare stack, as plain data. One tunnel serves two hostnames, one per
 * Worker stage; nothing here is shared between the stages except the tunnel itself. The entrypoint
 * `assistantOrigin.run.ts` turns this data into resources; `assistantOrigin.test.ts` checks that
 * the stages stay apart.
 */

/** The fixed infrastructure stage of the tunnel stack. It is not a Worker stage. */
export const assistantOriginInfrastructureStage = "assistant-origin";

export const tunnelHostSuffix = "cfargotunnel.com";

export type WorkerStage = "testing" | "production";

export type AssistantOriginStage = {
  readonly hostname: string;
  /** Loopback port that the tunnel forwards this hostname to and the listener binds. */
  readonly port: number;
  readonly accessApplicationName: string;
  readonly serviceTokenName: string;
  /** What the listener of this stage expects in the signed assertion's `aud`. */
  readonly audience: string;
  /** Which public key the listener of this stage verifies assertions with. */
  readonly publicKeyId: string;
  /** The name of the database credential the listener of this stage signs in with. */
  readonly databaseCredentialName: string;
};

export const assistantOriginStages = {
  testing: {
    hostname: "assistant-origin-testing.prumod.eu",
    port: 4101,
    accessApplicationName: "assistant-origin-testing",
    serviceTokenName: "assistant-origin-testing-worker",
    audience: "assistant-origin-testing",
    publicKeyId: "assistant-testing-1",
    databaseCredentialName: "assistant_testing",
  },
  production: {
    hostname: "assistant-origin.prumod.eu",
    port: 4102,
    accessApplicationName: "assistant-origin-production",
    serviceTokenName: "assistant-origin-production-worker",
    audience: "assistant-origin-production",
    publicKeyId: "assistant-production-1",
    databaseCredentialName: "assistant_production",
  },
} as const satisfies Record<WorkerStage, AssistantOriginStage>;

// SAFETY: assistantOriginStages is declared `satisfies Record<WorkerStage, ...>`, so its keys are
// exactly the WorkerStage names; Object.keys returns string[], which narrows to them here.
export const workerStages = Object.keys(assistantOriginStages) as ReadonlyArray<WorkerStage>;

/** The CNAME target of a tunnel's hostnames. */
export const tunnelTarget = (tunnelId: string) => `${tunnelId}.${tunnelHostSuffix}`;

/** One rule per hostname to its own loopback port, then the catch-all that Cloudflare requires. */
export const ingressRules: Array<{ hostname?: string; service: string }> = [
  ...workerStages.map((stage) => ({
    hostname: assistantOriginStages[stage].hostname,
    service: `http://127.0.0.1:${assistantOriginStages[stage].port}`,
  })),
  { service: "http_status:404" },
];

/**
 * One proxied CNAME per hostname. The content is the tunnel's cfargotunnel host, which exists only
 * once the tunnel does, so the entrypoint supplies it; this data does not know the tunnel id.
 */
export const dnsRecords = workerStages.map((stage) => ({
  stage,
  name: assistantOriginStages[stage].hostname,
  type: "CNAME" as const,
  proxied: true as const,
}));
