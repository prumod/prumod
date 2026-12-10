import * as Alchemy from "alchemy";
import * as Cloudflare from "alchemy/Cloudflare";
import * as Output from "alchemy/Output";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import {
  assistantOriginInfrastructureStage,
  assistantOriginStages,
  dnsRecords,
  ingressRules,
  tunnelTarget,
  workerStages,
  type WorkerStage,
} from "./src/assistantOrigin";

// The tunnel stack has one fixed infrastructure stage, separate from the Worker stages (testing,
// production) of alchemy.run.ts. Deploy it with `--stage assistant-origin` and
// `--config assistantOrigin.run.ts`; any other stage is refused before a resource is declared.
const infrastructureStage = Effect.gen(function* () {
  const stage = yield* Alchemy.Stage;

  if (stage !== assistantOriginInfrastructureStage)
    return yield* Effect.die(
      new Error(
        `The assistant origin stack runs only on stage ${assistantOriginInfrastructureStage}`,
      ),
    );

  return stage;
});

// The tunnel creates no DNS records itself: each hostname is its own proxied CNAME to the tunnel.
const dnsRecord = (
  record: (typeof dnsRecords)[number],
  zoneId: string,
  tunnelId: Output.Output<string>,
) =>
  Cloudflare.DNS.Record(`dns-${record.stage}`, {
    zoneId,
    name: record.name,
    type: record.type,
    content: Output.map(tunnelId, tunnelTarget),
    proxied: record.proxied,
  });

// The Worker of this stage is the only caller its Access application accepts.
const accessFor = (stage: WorkerStage) =>
  Effect.gen(function* () {
    const {
      accessApplicationName,
      hostname: domain,
      serviceTokenName,
    } = assistantOriginStages[stage];

    const token = yield* Cloudflare.Access.ServiceToken(`worker-token-${stage}`, {
      name: serviceTokenName,
    });

    const application = yield* Cloudflare.Access.Application(`access-${stage}`, {
      type: "self_hosted",
      name: accessApplicationName,
      domain,
      policies: [
        {
          name: `${accessApplicationName}-worker`,
          decision: "non_identity",
          include: [{ serviceToken: token.serviceTokenId }],
        },
      ],
    });

    return { token, application };
  });

export default Alchemy.Stack(
  "assistant-origin",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    yield* infrastructureStage;

    const zoneId = yield* Config.NonEmptyString("ASSISTANT_ORIGIN_ZONE_ID");

    const tunnel = yield* Cloudflare.Tunnel.Tunnel("assistant-origin", {
      name: "assistant-origin",
      ingress: ingressRules,
    });

    yield* Effect.forEach(dnsRecords, (record) => dnsRecord(record, zoneId, tunnel.tunnelId));
    yield* Effect.forEach(workerStages, accessFor);

    return { tunnelId: tunnel.tunnelId };
  }),
);
