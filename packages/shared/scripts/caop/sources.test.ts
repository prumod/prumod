import { describe, expect, it } from "vitest";
import caop2025 from "../../src/places/internal/caop2025.json";
import { caopDownloads } from "./sources.ts";

describe("the CAOP2025 downloads", () => {
  it("are the files the checked-in catalogue was built from, so a changed pin shows that the catalogue needs a new import", () => {
    expect(caop2025.sources).toEqual(
      caopDownloads.map((download) => ({ url: download.url, sha256: download.sha256 })),
    );
  });

  it("pin every zip by a SHA-256 and name the CAOP2025 edition in its address", () => {
    for (const download of caopDownloads) {
      expect(download.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(download.url).toMatch(/^https:\/\/geo2\.dgterritorio\.gov\.pt\/caop\/.*2025.*\.zip$/);
    }
  });
});
