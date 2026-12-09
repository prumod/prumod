import { describe, expect, it } from "vitest";
import { listingStatusOf } from "./listingStatus.js";

describe("listingStatusOf", () => {
  it("is loading while the first read is pending", () => {
    // result verification
    expect(listingStatusOf({ isPending: true, isError: false, data: undefined })).toBe("loading");
  });

  it("is failed when the read failed and there is no list to show", () => {
    // result verification
    expect(listingStatusOf({ isPending: false, isError: true, data: undefined })).toBe("failed");
  });

  it("keeps the list shown when a refresh fails, so the panel, the draft and the notice stay", () => {
    // result verification
    expect(listingStatusOf({ isPending: false, isError: true, data: { list: [] } })).toBe("shown");
  });

  it("shows the list when the read succeeded", () => {
    // result verification
    expect(listingStatusOf({ isPending: false, isError: false, data: { list: [] } })).toBe("shown");
  });
});
