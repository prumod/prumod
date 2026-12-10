import { verify, type KeyObject } from "node:crypto";
import { err, ok, type Result } from "@prumod/shared/model";
import { z } from "zod";

export interface AssertionExpectation {
  readonly publicKey: KeyObject;
  readonly audience: string;
  readonly method: string;
  readonly path: string;
  readonly bodyDigest: string;
  readonly nowSeconds: number;
}

export interface Assertion {
  readonly aud: string;
  readonly sid: string;
  readonly method: string;
  readonly path: string;
  readonly bodyDigest: string;
  readonly exp: number;
}

export type AssertionRejection =
  | "malformed"
  | "badSignature"
  | "expired"
  | "wrongAudience"
  | "wrongMethod"
  | "wrongPath"
  | "wrongBodyDigest";

const assertionSchema = z.object({
  aud: z.string(),
  sid: z.string(),
  method: z.string(),
  path: z.string(),
  bodyDigest: z.string(),
  exp: z.number(),
});

const parseAssertion = (body: Buffer): Result<Assertion, "malformed"> => {
  try {
    const parsed = assertionSchema.safeParse(JSON.parse(body.toString("utf8")));

    return parsed.success ? ok(parsed.data) : err("malformed");
  } catch {
    return err("malformed");
  }
};

const checkClaims = (
  assertion: Assertion,
  expected: AssertionExpectation,
): AssertionRejection | undefined =>
  (
    [
      [assertion.exp <= expected.nowSeconds, "expired"],
      [assertion.aud !== expected.audience, "wrongAudience"],
      [assertion.method !== expected.method, "wrongMethod"],
      [assertion.path !== expected.path, "wrongPath"],
      [assertion.bodyDigest !== expected.bodyDigest, "wrongBodyDigest"],
    ] as const
  ).find(([failed]) => failed)?.[1];

const decodeSegments = (
  token: string,
): Result<{ body: Buffer; signature: Buffer }, "malformed"> => {
  const segments = token.split(".");

  return segments.length === 2 && segments.every((segment) => segment !== "")
    ? ok({
        body: Buffer.from(segments[0]!, "base64url"),
        signature: Buffer.from(segments[1]!, "base64url"),
      })
    : err("malformed");
};

export const verifyAssertion = (
  token: string,
  expected: AssertionExpectation,
): Result<Assertion, AssertionRejection> => {
  const decoded = decodeSegments(token);

  if (!decoded.isOk) return err(decoded.error);

  const { body, signature } = decoded.value;

  if (!verify(null, body, expected.publicKey, signature)) return err("badSignature");

  const parsed = parseAssertion(body);

  if (!parsed.isOk) return err(parsed.error);

  const rejection = checkClaims(parsed.value, expected);

  return rejection === undefined ? ok(parsed.value) : err(rejection);
};
