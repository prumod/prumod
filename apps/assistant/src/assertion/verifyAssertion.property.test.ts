import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { verifyAssertion, type Assertion, type AssertionExpectation } from "./verifyAssertion.ts";

const reporting = process.env.PROPERTY_REPORT === "1";

const primaryKeyPair = generateKeyPairSync("ed25519");
const foreignKeyPair = generateKeyPairSync("ed25519");

function signRaw(body: Buffer, privateKey: KeyObject): string {
  const signature = sign(null, body, privateKey);

  return `${body.toString("base64url")}.${signature.toString("base64url")}`;
}

function flipOneByte(bytes: Buffer, index: number): Buffer {
  const copy = Buffer.from(bytes);

  if (copy.length === 0) return Buffer.from([1]);

  const target = index % copy.length;

  copy[target] = (copy[target]! ^ 0xff) & 0xff;

  return copy;
}

const claimText = fc.oneof(
  fc.constantFrom(
    "assistant-origin-testing.prumod.eu",
    "assistant-origin.prumod.eu",
    "GET",
    "POST",
    "/v1/conversations/1",
    "/v1/conversations/2",
    "sha256:abc",
    "sha256:def",
    "session-1",
    "session-2",
  ),
  fc.string({ maxLength: 48 }),
);

const finiteTimestamp = fc.double({
  min: -1_000_000_000,
  max: 4_000_000_000,
  noNaN: true,
  noDefaultInfinity: true,
});

const expectationArbitrary = fc.record({
  audience: claimText,
  method: claimText,
  path: claimText,
  bodyDigest: claimText,
  nowSeconds: finiteTimestamp,
});

const maybeAlter = (expected: string) =>
  fc.oneof({ weight: 3, arbitrary: fc.constant(expected) }, { weight: 2, arbitrary: claimText });

const scenarioArbitrary = expectationArbitrary.chain((expected) =>
  fc.record({
    expected: fc.constant<AssertionExpectation>({
      ...expected,
      publicKey: primaryKeyPair.publicKey,
    }),
    claims: fc.record<Assertion>({
      aud: maybeAlter(expected.audience),
      sid: claimText,
      method: maybeAlter(expected.method),
      path: maybeAlter(expected.path),
      bodyDigest: maybeAlter(expected.bodyDigest),
      exp: fc.oneof(
        { weight: 2, arbitrary: fc.constant(expected.nowSeconds) },
        {
          weight: 3,
          arbitrary: fc.integer({ min: 1, max: 3600 }).map((delta) => expected.nowSeconds + delta),
        },
        {
          weight: 3,
          arbitrary: fc.integer({ min: 1, max: 3600 }).map((delta) => expected.nowSeconds - delta),
        },
        { weight: 1, arbitrary: finiteTimestamp },
      ),
    }),
    usePrimaryKey: fc.boolean(),
    tamperBody: fc.boolean(),
    tamperSignature: fc.boolean(),
    flipIndex: fc.nat({ max: 256 }),
  }),
);

function tokenFor(scenario: {
  claims: Assertion;
  usePrimaryKey: boolean;
  tamperBody: boolean;
  tamperSignature: boolean;
  flipIndex: number;
}): string {
  const originalBody = Buffer.from(JSON.stringify(scenario.claims), "utf8");

  const signer = scenario.usePrimaryKey ? primaryKeyPair.privateKey : foreignKeyPair.privateKey;

  const originalSignature = sign(null, originalBody, signer);

  const body = scenario.tamperBody ? flipOneByte(originalBody, scenario.flipIndex) : originalBody;

  const signature = scenario.tamperSignature
    ? flipOneByte(originalSignature, scenario.flipIndex)
    : originalSignature;

  return `${body.toString("base64url")}.${signature.toString("base64url")}`;
}

function outcomeOf(token: string, expected: AssertionExpectation): string {
  const result = verifyAssertion(token, expected);

  return result.isOk ? "accepted" : result.error;
}

describe("verifyAssertion properties", () => {
  it("accepts an assertion if and only if its signature is valid, all claims match, and it is before expiry", () => {
    fc.assert(
      fc.property(scenarioArbitrary, (scenario) => {
        const token = tokenFor(scenario);
        const result = verifyAssertion(token, scenario.expected);

        const signatureValid =
          scenario.usePrimaryKey && !scenario.tamperBody && !scenario.tamperSignature;

        const claimsMatch =
          scenario.claims.exp > scenario.expected.nowSeconds &&
          scenario.claims.aud === scenario.expected.audience &&
          scenario.claims.method === scenario.expected.method &&
          scenario.claims.path === scenario.expected.path &&
          scenario.claims.bodyDigest === scenario.expected.bodyDigest;

        const shouldAccept = signatureValid && claimsMatch;

        expect(result.isOk).toBe(shouldAccept);

        if (result.isOk) {
          expect(result.value).toEqual(scenario.claims);
        } else if (!signatureValid) {
          expect(result.error).toBe("badSignature");
        } else if (scenario.claims.exp <= scenario.expected.nowSeconds) {
          expect(result.error).toBe("expired");
        } else if (scenario.claims.aud !== scenario.expected.audience) {
          expect(result.error).toBe("wrongAudience");
        } else if (scenario.claims.method !== scenario.expected.method) {
          expect(result.error).toBe("wrongMethod");
        } else if (scenario.claims.path !== scenario.expected.path) {
          expect(result.error).toBe("wrongPath");
        } else {
          expect(result.error).toBe("wrongBodyDigest");
        }
      }),
    );

    if (reporting) {
      fc.statistics(
        scenarioArbitrary,
        (scenario) => outcomeOf(tokenFor(scenario), scenario.expected),
        { logger: console.log },
      );
    }
  });

  it("never accepts or throws on arbitrary or malformed token strings", () => {
    const malformedToken = fc.oneof(
      fc.string(),
      fc
        .tuple(fc.string(), fc.string())
        .map(
          ([left, right]) =>
            `${Buffer.from(left).toString("base64url")}.${Buffer.from(right).toString("base64url")}`,
        ),
      fc.anything().map((payload) => {
        const serialized = JSON.stringify(payload) ?? "undefined";

        return signRaw(Buffer.from(serialized, "utf8"), primaryKeyPair.privateKey);
      }),
    );

    fc.assert(
      fc.property(malformedToken, expectationArbitrary, (token, expected) => {
        const result = verifyAssertion(token, {
          ...expected,
          publicKey: primaryKeyPair.publicKey,
        });

        expect(result.isOk).toBe(false);
      }),
    );

    if (reporting) {
      fc.statistics(
        fc.tuple(malformedToken, expectationArbitrary),
        ([token, expected]) =>
          outcomeOf(token, { ...expected, publicKey: primaryKeyPair.publicKey }),
        { logger: console.log },
      );
    }
  });
});
