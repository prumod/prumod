import { user } from "@prumod/db/schema/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../tests/support/disposableDatabase.js";
import { companyTable } from "../../../company/company.server.js";
import { Access } from "../../domain/Access.entity.js";
import {
  AccessChangedConcurrently,
  ChangeAccessUseCase,
} from "../../useCases/changeAccess/changeAccess.useCase.js";
import { GetMyAccessUseCase } from "../../useCases/getMyAccess/getMyAccess.useCase.js";
import { DrizzleAccessRepository } from "./DrizzleAccessRepository.server.js";

describe("a write that lands between the read and the write of an access transition", () => {
  let database: DisposableDatabase;
  let repository: DrizzleAccessRepository;
  let companyId: string;

  beforeEach(async () => {
    database = await createDisposableDatabase();
    repository = new DrizzleAccessRepository(database.db);

    const [company] = await database.db
      .insert(companyTable)
      .values({
        name: "Prumod de teste",
        morada: "Rua de teste, 1",
        locationLabel: "Leiria",
        latitude: 39.7436,
        longitude: -8.8071,
      })
      .returning({ id: companyTable.id });

    companyId = company!.id;
    await database.db.insert(user).values(
      ["helena", "ana", "bruno"].map((id) => ({
        id,
        name: id,
        email: id + "@exemplo.test",
        emailVerified: true,
      })),
    );
  });

  afterEach(async () => {
    await database.close();
  });

  it("refuses the status change decided on a status that another change replaced", async () => {
    const administrator = new Access("helena", true, "approved", companyId);

    await repository.insertAccessIfAbsent(administrator);
    await repository.insertAccessIfAbsent(new Access("ana", false, "pending", companyId));
    const find = repository.findAccess.bind(repository);

    vi.spyOn(repository, "findAccess").mockImplementationOnce(async (userId) => {
      const read = await find(userId);

      await repository.transitionStatus("ana", "pending", "revoked");

      return read;
    });

    const changed = await new ChangeAccessUseCase({ repository, actor: administrator }).execute({
      userId: "ana",
      action: "approve",
    });

    expect(!changed.isOk && changed.error).toBeInstanceOf(AccessChangedConcurrently);
    expect((await repository.findAccess("ana"))?.status).toBe("revoked");
  });

  it("joins the bootstrap person as pending when another administrator appears after the check", async () => {
    const hasAdministrator = repository.hasAdministrator.bind(repository);

    vi.spyOn(repository, "hasAdministrator").mockImplementationOnce(async () => {
      const read = await hasAdministrator();

      await repository.grantGuestAccess(new Access("bruno", true, "approved", companyId));

      return read;
    });

    const joined = await new GetMyAccessUseCase({
      repository,
      bootstrapEmail: "ana@exemplo.test",
      readOnly: false,
    }).execute({ id: "ana", name: "ana", email: "ana@exemplo.test", emailVerified: true });

    expect(joined.getOrThrow()).toMatchObject({ administrator: false, status: "pending" });
    expect((await repository.findAccess("bruno"))?.administrator).toBe(true);
  });
});
