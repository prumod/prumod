import { describe, expect, it } from "vitest";
import { AdministratorRequired } from "../../../domain/exceptions/administratorRequired.exception.js";
import { CannotChangeOwnAccess } from "../../../domain/Access.entity.js";
import {
  AccessChangedConcurrently,
  PersonNotFound,
} from "../../../useCases/changeAccess/changeAccess.useCase.js";
import { changeAccessStatusOf } from "./refusalStatus.js";

describe("the HTTP status of an access change refusal (#342)", () => {
  it("answers an unknown person with 404, and a change the domain refuses with 403", () => {
    expect(changeAccessStatusOf(new PersonNotFound())).toBe(404);
    expect(changeAccessStatusOf(new CannotChangeOwnAccess())).toBe(403);
    expect(changeAccessStatusOf(new AdministratorRequired())).toBe(403);
  });

  it("answers a lost transition with 409", () => {
    expect(changeAccessStatusOf(new AccessChangedConcurrently())).toBe(409);
  });
});
