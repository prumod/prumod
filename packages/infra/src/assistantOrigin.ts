export const assistantOriginInfrastructureStage = "assistant-origin";

export const tunnelHostSuffix = "cfargotunnel.com";

export type WorkerStage = "testing" | "production";

export type AssistantOriginStage = {
  readonly hostname: string;
  readonly port: number;
  readonly accessApplicationName: string;
  readonly serviceTokenName: string;
  readonly audience: string;
  readonly publicKeyId: string;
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

export const tunnelTarget = (tunnelId: string) => `${tunnelId}.${tunnelHostSuffix}`;

export const ingressRules: Array<{ hostname?: string; service: string }> = [
  ...workerStages.map((stage) => ({
    hostname: assistantOriginStages[stage].hostname,
    service: `http://127.0.0.1:${assistantOriginStages[stage].port}`,
  })),
  { service: "http_status:404" },
];

export const dnsRecords = workerStages.map((stage) => ({
  stage,
  name: assistantOriginStages[stage].hostname,
  type: "CNAME" as const,
  proxied: true as const,
}));
