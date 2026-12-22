import { describe, expect, it } from "vitest";
import { Access } from "../../domain/Access.entity.js";
import { InMemoryAccessRepositorySpy } from "../../repos/access/InMemoryAccessRepositorySpy.js";
import { AccessChangedConcurrently, ChangeAccessUseCase } from "./changeAccess.useCase.js";

const companyId = "company";
const administrator = new Access("admin", true, "approved", companyId);

async function repositoryWithPendingPerson() {
  const repository = new InMemoryAccessRepositorySpy(companyId);
  repository.addPerson({ userId: "admin", name: "Admin", email: "admin@example.test" });
  repository.addPerson({ userId: "ana", name: "Ana", email: "ana@example.test" });
  await repository.insertAccessIfAbsent(administrator);
  await repository.insertAccessIfAbsent(new Access("ana", false, "pending", companyId));

  return repository;
}

describe("ChangeAccessUseCase", () => {
  it("lets exactly one concurrent transition from the same observed status commit", async () => {
    const repository = await repositoryWithPendingPerson();
    const useCase = new ChangeAccessUseCase({ repository, actor: administrator });

    const [approved, revoked] = await Promise.all([
      useCase.execute({ userId: "ana", action: "approve" }),
      useCase.execute({ userId: "ana", action: "revoke" }),
    ]);

    const results = [approved, revoked];

    expect(results.filter((result) => result.isOk)).toHaveLength(1);
    expect(
      results
        .filter((result) => !result.isOk)
        .some((result) => result.error instanceof AccessChangedConcurrently),
    ).toBe(true);
    expect(["approved", "revoked"]).toContain((await repository.findAccess("ana"))?.status);
  });

  it("treats a duplicate identical change that loses the CAS as already done", async () => {
    const repository = await repositoryWithPendingPerson();
    const useCase = new ChangeAccessUseCase({ repository, actor: administrator });

    const results = await Promise.all([
      useCase.execute({ userId: "ana", action: "approve" }),
      useCase.execute({ userId: "ana", action: "approve" }),
    ]);

    expect(results.map((result) => result.isOk && result.value.status)).toEqual([
      "approved",
      "approved",
    ]);
    // Both read "pending" before either wrote; the loser re-reads once and finds its goal done.
    expect(repository.callsTo("transitionStatus")).toHaveLength(2);
    expect(repository.callsTo("findAccess")).toHaveLength(3);
  });
});
