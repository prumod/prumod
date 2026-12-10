import { describe, expect, it } from "vitest";
import {
  assistantOriginInfrastructureStage,
  assistantOriginStages,
  dnsRecords,
  ingressRules,
  tunnelTarget,
  workerStages,
} from "./assistantOrigin";

const tunnelId = "11111111-2222-3333-4444-555555555555";
const { testing, production } = assistantOriginStages;

describe("assistant origin stages", () => {
  it("share no hostname, port, audience, key id, credential, Access application or token name", () => {
    const fields = [
      "hostname",
      "port",
      "audience",
      "publicKeyId",
      "databaseCredentialName",
      "accessApplicationName",
      "serviceTokenName",
    ] as const;

    fields.forEach((field) => expect(testing[field]).not.toBe(production[field]));
  });

  it("keeps every value of one stage out of the other stage's values", () => {
    const valuesOf = (stage: typeof testing | typeof production) =>
      Object.values(stage).map(String);

    expect(valuesOf(testing).filter((value) => valuesOf(production).includes(value))).toEqual([]);
  });

  it("names two Worker stages", () => {
    expect(workerStages).toEqual(["testing", "production"]);
  });

  it("is not itself a Worker stage", () => {
    expect(workerStages).not.toContain(assistantOriginInfrastructureStage);
  });
});

describe("ingress rules", () => {
  it("send each hostname to its own port and nowhere else", () => {
    expect(ingressRules.filter((rule) => rule.hostname === testing.hostname)).toEqual([
      { hostname: testing.hostname, service: `http://127.0.0.1:${testing.port}` },
    ]);
    expect(ingressRules.filter((rule) => rule.hostname === production.hostname)).toEqual([
      { hostname: production.hostname, service: `http://127.0.0.1:${production.port}` },
    ]);
  });

  it("never route a hostname to the other stage's port", () => {
    expect(ingressRules.find((rule) => rule.hostname === testing.hostname)?.service).not.toContain(
      String(production.port),
    );
    expect(
      ingressRules.find((rule) => rule.hostname === production.hostname)?.service,
    ).not.toContain(String(testing.port));
  });

  it("listen on loopback only", () => {
    ingressRules
      .filter((rule) => rule.hostname !== undefined)
      .forEach((rule) => expect(rule.service).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/));
  });

  it("end with the catch-all and have no other rule without a hostname", () => {
    expect(ingressRules.at(-1)).toEqual({ service: "http_status:404" });
    expect(ingressRules.filter((rule) => rule.hostname === undefined)).toHaveLength(1);
  });

  it("serve no hostname other than the two stages' hostnames", () => {
    expect(ingressRules.flatMap((rule) => (rule.hostname ? [rule.hostname] : [])).sort()).toEqual(
      [testing.hostname, production.hostname].sort(),
    );
  });
});

describe("DNS records", () => {
  it("are proxied CNAMEs", () => {
    dnsRecords.forEach((record) => {
      expect(record.type).toBe("CNAME");
      expect(record.proxied).toBe(true);
    });
  });

  it("name each stage's hostname once and no other", () => {
    expect(dnsRecords.map((record) => [record.stage, record.name])).toEqual([
      ["testing", testing.hostname],
      ["production", production.hostname],
    ]);
  });

  it("point at the tunnel's cfargotunnel host, which the entrypoint sets as each record's content", () => {
    expect(tunnelTarget(tunnelId)).toBe(`${tunnelId}.cfargotunnel.com`);
  });
});

describe("hostnames", () => {
  it("appear in their own stage only", () => {
    expect(
      workerStages.filter((stage) => assistantOriginStages[stage].hostname === testing.hostname),
    ).toEqual(["testing"]);
    expect(
      workerStages.filter((stage) => assistantOriginStages[stage].hostname === production.hostname),
    ).toEqual(["production"]);
  });

  it("are the documented ones", () => {
    expect(testing.hostname).toBe("assistant-origin-testing.prumod.eu");
    expect(production.hostname).toBe("assistant-origin.prumod.eu");
  });

  it("never contain the other stage's hostname as an Access application name or token name", () => {
    expect(testing.accessApplicationName).not.toContain(production.accessApplicationName);
    expect(production.serviceTokenName).not.toContain("testing");
    expect(testing.serviceTokenName).not.toContain("production");
  });
});
