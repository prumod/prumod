import { describe, expect, it } from "vitest";
import { InvalidCompanyProfile } from "../../../domain/exceptions/invalidCompanyProfile.exception.js";
import { NothingToChange } from "../../../domain/exceptions/nothingToChange.exception.js";
import { updateCompanyProfileStatusOf } from "./refusalStatus.js";

describe("the HTTP status of a company profile refusal (#342)", () => {
  it("answers a profile with nothing to change with 422, and an invalid one with 400", () => {
    expect(updateCompanyProfileStatusOf(new NothingToChange())).toBe(422);
    expect(updateCompanyProfileStatusOf(new InvalidCompanyProfile())).toBe(400);
  });
});
