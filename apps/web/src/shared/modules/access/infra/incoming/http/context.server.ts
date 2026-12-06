import { err, Exception, ok, type Result } from "@prumod/shared/model";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { DrizzleAccessRepository } from "../../../repos/access/DrizzleAccessRepository.server.js";
import { DrizzleCompanyRepository } from "../../../../company/company.server.js";
import type { Company } from "../../../../company/company.js";
import type { Access } from "../../../domain/Access.entity.js";
import { AdministratorRequired } from "../../../domain/exceptions/administratorRequired.exception.js";
import type { SignedInPerson } from "../../../domain/SignedInPerson.js";
import type { AccessRepository } from "../../../repos/access/access.repository.js";
import type { Database } from "@prumod/db";
import { getRuntime } from "../../../../../../runtime.server.js";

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

export type SignedInRefusal = OriginNotAllowed | Unauthenticated;

export type ApprovedRefusal =
  | OriginNotAllowed
  | Unauthenticated
  | AccessNotApproved
  | AdministratorRequired;

export type SignedInContext = {
  readonly user: SignedInPerson;
  readonly bootstrapEmail: string;
  readonly repository: AccessRepository;
};

export type ApprovedContext = {
  readonly user: SignedInPerson;
  readonly access: Access;
  readonly repository: AccessRepository;
  readonly company: Company;
  readonly database: Database;
};

const statusByRefusal: Record<ApprovedRefusal["_tag"], 401 | 403> = {
  Unauthenticated: 401,
  OriginNotAllowed: 403,
  AccessNotApproved: 403,
  AdministratorRequired: 403,
};

/** Maps a context refusal exception to the HTTP Response that TanStack Start returns when thrown. */
export function accessRefusalResponse(refusal: ApprovedRefusal): Response {
  return Response.json(
    { error: refusal.message },
    { status: statusByRefusal[refusal._tag], headers: { "Cache-Control": "no-store" } },
  );
}

// Checks the origin of a write (403) and the session (401). It does not check approval, because
// the caller may be pending or revoked. Used by the server function that finds or creates the
// caller's row.
export async function signedInContext(
  options: { write?: boolean } = {},
): Promise<Result<SignedInContext, SignedInRefusal>> {
  setResponseHeader("Cache-Control", "no-store");

  const runtime = getRuntime();
  const request = getRequest();

  if (options.write && request.headers.get("origin") !== runtime.config.origin)
    return err(new OriginNotAllowed());

  const session = await runtime.auth.api.getSession({ headers: request.headers });

  if (!session) return err(new Unauthenticated());

  // SAFETY: the session comes from better-auth's user table, which has the fields of SignedInPerson.
  return ok({
    user: session.user as SignedInPerson,
    bootstrapEmail: runtime.config.bootstrapAdministratorEmail,
    repository: new DrizzleAccessRepository(runtime.db),
  });
}

// Checks in order: the origin of a write (403), the session (401), then approval (403). It only
// reads the access row, then the person's company; GetMyAccess is the one place that creates rows.
export async function approvedContext(
  options: { write?: boolean; administrator?: boolean } = {},
): Promise<Result<ApprovedContext, ApprovedRefusal>> {
  setResponseHeader("Cache-Control", "no-store");

  const runtime = getRuntime();
  const request = getRequest();

  if (options.write && request.headers.get("origin") !== runtime.config.origin)
    return err(new OriginNotAllowed());

  const session = await runtime.auth.api.getSession({ headers: request.headers });

  if (!session) return err(new Unauthenticated());

  const repository: AccessRepository = new DrizzleAccessRepository(runtime.db);
  const access = await repository.findAccess(session.user.id);

  if (!access?.approved) return err(new AccessNotApproved());

  if (options.administrator && !access.administrator) return err(new AdministratorRequired());

  const company = await new DrizzleCompanyRepository(runtime.db).get(access.companyId);

  if (!company) throw new Error("The access row names a company that does not exist.");

  // SAFETY: the session comes from better-auth's user table, which has the fields of SignedInPerson.
  return ok({
    user: session.user as SignedInPerson,
    access,
    repository,
    company,
    database: runtime.db,
  });
}
