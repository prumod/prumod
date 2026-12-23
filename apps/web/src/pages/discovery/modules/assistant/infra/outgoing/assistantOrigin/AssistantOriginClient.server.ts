import { describeError, Log, type ErrorDescription } from "@prumod/shared/log";
import { err, ok, type Result } from "@prumod/shared/model";
import { z } from "zod";
import type {
  AssistantOrigin,
  OriginConversationHeader,
  OriginConversationRead,
  OriginRefusal,
} from "../../../domain/assistantOrigin.js";
import { OriginConversationNotFound } from "../../../domain/exceptions/originConversationNotFound.exception.js";
import { OriginUnauthorized } from "../../../domain/exceptions/originUnauthorized.exception.js";
import { OriginUnavailable } from "../../../domain/exceptions/originUnavailable.exception.js";
import { importSigningKey } from "./originAssertion.js";
import { conversationRequest, type OriginRequestSettings } from "./originRequest.js";

export type AssistantOriginSettings = OriginRequestSettings & {
  /** The stage's Ed25519 private key, a PKCS8 PEM. */
  readonly privateKey: string;
};

/** The only fields of the origin's answer that the client reads: external input, checked at this boundary. */
const conversationHeaderSchema = z.object({
  id: z.string(),
  companyId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** How long the Worker waits for the PC before it gives up. */
const ORIGIN_TIMEOUT_MS = 10_000;

type UnavailableReason =
  | { readonly reason: "body" }
  | ({ readonly reason: "network" } & ErrorDescription)
  | { readonly reason: "status"; readonly status: number };

/**
 * Calls the assistant origin of the Worker's stage, signing each request with the stage's key
 * (design «Assistant origin»). It reads one route, a conversation's header. A 401 and a 404 are the
 * origin's own refusals; the network failing, any other status, or a 200 that is not a header is
 * `OriginUnavailable`. No refusal, log line or error carries the key, the Access secret or the
 * assertion. A key that cannot sign is a configuration error, which throws.
 */
export class AssistantOriginClient implements AssistantOrigin {
  constructor(
    private readonly settings: AssistantOriginSettings,
    private readonly send: (request: Request) => Promise<Response> = (request) =>
      fetch(request, { signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS) }),
    private readonly log = new Log(),
    /** The id of the request being served, so that the origin's log lines carry it too. */
    private readonly requestId?: string,
  ) {}

  /** Logs the kind of failure, the status and the error's class: never a header, a body or an error's text. */
  private unavailable(reason: UnavailableReason) {
    this.log.error("assistant_origin_unavailable", reason);

    return err(new OriginUnavailable());
  }

  async readConversationHeader(
    read: OriginConversationRead,
  ): Promise<Result<OriginConversationHeader, OriginRefusal>> {
    const key = await importSigningKey(this.settings.privateKey);
    const request = await conversationRequest(this.settings, key, read, this.requestId);

    let response: Response;

    try {
      response = await this.send(request);
    } catch (error) {
      return this.unavailable({ reason: "network", ...describeError(error) });
    }

    if (response.status === 401) return err(new OriginUnauthorized());

    if (response.status === 404) return err(new OriginConversationNotFound());

    if (response.status !== 200)
      return this.unavailable({ reason: "status", status: response.status });

    const header = conversationHeaderSchema.safeParse(await response.json().catch(() => undefined));

    return header.success ? ok(header.data) : this.unavailable({ reason: "body" });
  }
}
