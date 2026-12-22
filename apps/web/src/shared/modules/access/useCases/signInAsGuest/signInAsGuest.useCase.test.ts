import { describe, expect, it } from "vitest";
import { Access } from "../../domain/Access.entity.js";
import { InMemoryAccessRepositorySpy } from "../../repos/access/InMemoryAccessRepositorySpy.js";
import { SignInAsGuestUseCase } from "./signInAsGuest.useCase.js";

async function repositoryWithAdministrator() {
  const repository = new InMemoryAccessRepositorySpy("company");
  repository.addPerson({ userId: "admin", name: "Admin", email: "admin@example.test" });
  repository.addPerson({ userId: "guest", name: "Guest", email: "guest@example.test" });
  await repository.insertAccessIfAbsent(new Access("admin", true, "approved", "company"));

  return repository;
}

describe("SignInAsGuestUseCase", () => {
  it("hands the administrator role over to a guest administrator", async () => {
    const repository = await repositoryWithAdministrator();

    const result = await new SignInAsGuestUseCase({ repository }).execute(
      { userId: "guest" },
      { administrator: true },
    );

    expect(result.isOk && result.value).toMatchObject({ administrator: true, status: "approved" });
    expect(await repository.findAccess("admin")).toMatchObject({
      administrator: false,
      status: "approved",
    });
  });

  it("approves a guest who only reads, leaving the administrator in place", async () => {
    const repository = await repositoryWithAdministrator();

    const result = await new SignInAsGuestUseCase({ repository }).execute(
      { userId: "guest" },
      { administrator: false },
    );

    expect(result.isOk && result.value).toMatchObject({ administrator: false, status: "approved" });
    expect((await repository.findAccess("admin"))?.administrator).toBe(true);
  });
});
