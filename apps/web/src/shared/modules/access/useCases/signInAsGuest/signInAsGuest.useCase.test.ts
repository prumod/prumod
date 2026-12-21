import { describe, expect, it } from "vitest";
import { Access } from "../../domain/Access.entity.js";
import { InMemoryAccessRepositorySpy } from "../../repos/access/InMemoryAccessRepositorySpy.js";
import { GuestAccessChangedConcurrently, SignInAsGuestUseCase } from "./signInAsGuest.useCase.js";

class RevokingRepository extends InMemoryAccessRepositorySpy {
  override async replaceIfCurrent(current: Access, next: Access) {
    if (current.userId === "guest") {
      await super.transitionStatus(current.userId, current.status, "revoked");

      return false;
    }

    return super.replaceIfCurrent(current, next);
  }
}

class LosingRepository extends InMemoryAccessRepositorySpy {
  override async replaceIfCurrent() {
    return false;
  }
}

// The administrator demotion commits, then the guest's own row changes before its grant.
class GuestGrantLosingRepository extends InMemoryAccessRepositorySpy {
  override async replaceIfCurrent(current: Access, next: Access) {
    if (current.userId === "guest") return false;

    return super.replaceIfCurrent(current, next);
  }
}

// The administrator demotion commits, then reading the installation's company fails.
class ThrowingAfterDemotionRepository extends InMemoryAccessRepositorySpy {
  override async installationCompanyId(): Promise<string> {
    throw new Error("network");
  }
}

async function repositoryWith(repository: InMemoryAccessRepositorySpy) {
  repository.addPerson({ userId: "admin", name: "Admin", email: "admin@example.test" });
  repository.addPerson({ userId: "guest", name: "Guest", email: "guest@example.test" });
  await repository.insertAccessIfAbsent(new Access("admin", true, "approved", "company"));

  return repository;
}

describe("SignInAsGuestUseCase", () => {
  it("returns a conflict when the guest row changed during sign-in", async () => {
    const repository = new RevokingRepository("company");
    repository.addPerson({ userId: "guest", name: "Guest", email: "guest@example.test" });
    await repository.insertAccessIfAbsent(new Access("guest", false, "approved", "company"));

    const result = await new SignInAsGuestUseCase({ repository }).execute(
      { userId: "guest" },
      { administrator: false },
    );

    expect(result.isOk).toBe(false);

    if (!result.isOk) expect(result.error).toBeInstanceOf(GuestAccessChangedConcurrently);
  });

  it("hands the administrator role over to a guest administrator", async () => {
    const repository = await repositoryWith(new InMemoryAccessRepositorySpy("company"));

    const result = await new SignInAsGuestUseCase({ repository }).execute(
      { userId: "guest" },
      { administrator: true },
    );

    expect(result.isOk && result.value.administrator).toBe(true);
    expect((await repository.findAccess("admin"))?.administrator).toBe(false);
  });

  it("restores the demoted administrator when the guest grant then loses its race", async () => {
    const repository = await repositoryWith(new GuestGrantLosingRepository("company"));
    await repository.insertAccessIfAbsent(new Access("guest", false, "approved", "company"));

    const result = await new SignInAsGuestUseCase({ repository }).execute(
      { userId: "guest" },
      { administrator: true },
    );

    expect(result.isOk).toBe(false);

    if (!result.isOk) expect(result.error).toBeInstanceOf(GuestAccessChangedConcurrently);
    expect(await repository.findAccess("admin")).toMatchObject({
      administrator: true,
      status: "approved",
    });
  });

  it("restores the demoted administrator when the guest grant throws", async () => {
    const repository = await repositoryWith(new ThrowingAfterDemotionRepository("company"));

    await expect(
      new SignInAsGuestUseCase({ repository }).execute(
        { userId: "guest" },
        { administrator: true },
      ),
    ).rejects.toThrow("network");
    expect((await repository.findAccess("admin"))?.administrator).toBe(true);
  });

  it("returns a conflict when an administrator demotion loses its CAS", async () => {
    const repository = await repositoryWith(new LosingRepository("company"));

    const result = await new SignInAsGuestUseCase({ repository }).execute(
      { userId: "guest" },
      { administrator: true },
    );

    expect(result.isOk).toBe(false);

    if (!result.isOk) expect(result.error).toBeInstanceOf(GuestAccessChangedConcurrently);
  });
});
