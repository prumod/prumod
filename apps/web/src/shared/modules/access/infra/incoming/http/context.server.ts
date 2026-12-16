import { err, Exception, ok, type Result } from "@prumod/shared/model";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import type { Company, CompanyRepository } from "../../../../company/company.js";
import type { Access } from "../../../domain/Access.entity.js";
import { AdministratorRequired } from "../../../domain/exceptions/administratorRequired.exception.js";
import type { SignedInPerson } from "../../../domain/SignedInPerson.js";
import type { AccessRepository } from "../../../repos/access/access.repository.js";
import type { Database } from "@prumod/db";
import type { getRuntime } from "../../../../../../runtime.server.js";
import { HttpStatus } from "../../../../../api/httpStatus.js";

export type RequestRuntime = ReturnType<typeof getRuntime>;

export class OriginNotAllowed extends Exception("OriginNotAllowed")<{ message: string }> {
  constructor() {
    super({ message: "Origem não permitida." });
  }
}

export class Unauthenticated extends Exception("Unauthenticated")<{ message: string }> {
  constructor() {
    super({ message: "Sem sessão iniciada." });
  }
}

export class AccessNotApproved extends Exception("AccessNotApproved")<{ message: string }> {
  constructor() {
    super({ message: "Acesso não aprovado." });
  }
}

/** A write on a read-only stage (testing, demo): nothing is written there, whoever asks. */
export class StageReadOnly extends Exception("StageReadOnly")<{ message: string }> {
  constructor() {
    super({ message: "Esta instalação é só de leitura." });
  }
}

export type SignedInRefusal = OriginNotAllowed | Unauthenticated;

export type ApprovedRefusal =
  | OriginNotAllowed
  | StageReadOnly
  | Unauthenticated
  | AccessNotApproved
  | AdministratorRequired;

export type SignedInContext = {
  readonly user: SignedInPerson;
  readonly bootstrapEmail: string | undefined;
  readonly repository: AccessRepository;
};

export type ApprovedContext = {
  readonly user: SignedInPerson;
  /** The id of the session that signed the request in: the assistant origin judges the session by it. */
  readonly sessionId: string;
  readonly access: Access;
  readonly repository: AccessRepository;
  readonly company: Company;
  readonly database: Database;
};

/** Maps a context refusal exception to the HTTP Response that TanStack Start returns when thrown. */
export function accessRefusalResponse(refusal: ApprovedRefusal): Response {
  const status = refusal.match({
    Unauthenticated: () => HttpStatus.Unauthorized,
    OriginNotAllowed: () => HttpStatus.Forbidden,
    StageReadOnly: () => HttpStatus.Forbidden,
    AccessNotApproved: () => HttpStatus.Forbidden,
    AdministratorRequired: () => HttpStatus.Forbidden,
  });

  return Response.json(
    { error: refusal.message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

// Checks the origin of a write (403) and the session (401). It does not check approval, because
// the caller may be pending or revoked. Used by the server function that finds or creates the
// caller's row.
export async function signedInContext(
  runtime: RequestRuntime,
  repository: AccessRepository,
  options: { write?: boolean } = {},
): Promise<Result<SignedInContext, SignedInRefusal>> {
  setResponseHeader("Cache-Control", "no-store");

  const request = getRequest();

  if (options.write && request.headers.get("origin") !== runtime.config.origin)
    return err(new OriginNotAllowed());

  const session = await runtime.auth.api.getSession({ headers: request.headers });

  if (!session) return err(new Unauthenticated());

  // SAFETY: the session comes from better-auth's user table, which has the fields of SignedInPerson.
  return ok({
    user: session.user as SignedInPerson,
    bootstrapEmail: runtime.config.bootstrapAdministratorEmail,
    repository,
  });
}

// Checks in order: the origin of a write (403), a write on a read-only stage (403), the session
// (401), then approval (403). Every server function that writes passes `write: true`, so this is
// the one gate that keeps testing and demo read-only; the read-only stage test posts every write
// server function of the build and expects this refusal. It only reads the access row, then the
// person's company; GetMyAccess is the one place that creates rows.
export async function approvedContext(
  runtime: RequestRuntime,
  repositories: { readonly access: AccessRepository; readonly company: CompanyRepository },
  options: { write?: boolean; administrator?: boolean } = {},
): Promise<Result<ApprovedContext, ApprovedRefusal>> {
  setResponseHeader("Cache-Control", "no-store");

  const request = getRequest();

  if (options.write && request.headers.get("origin") !== runtime.config.origin)
    return err(new OriginNotAllowed());

  if (options.write && runtime.config.readOnly) return err(new StageReadOnly());

  const session = await runtime.auth.api.getSession({ headers: request.headers });

  if (!session) return err(new Unauthenticated());

  const access = await repositories.access.findAccess(session.user.id);

  if (!access?.approved) return err(new AccessNotApproved());

  if (options.administrator && !access.administrator) return err(new AdministratorRequired());

  const company = await repositories.company.get(access.companyId);

  if (!company) throw new Error("The access row names a company that does not exist.");

  // SAFETY: the session comes from better-auth's user table, which has the fields of SignedInPerson.
  return ok({
    user: session.user as SignedInPerson,
    sessionId: session.session.id,
    access,
    repository: repositories.access,
    company,
    database: runtime.db,
  });
}
