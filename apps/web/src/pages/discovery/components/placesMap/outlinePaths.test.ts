import { describe, expect, it } from "vitest";
import { projectFromCompany } from "./projectFromCompany.js";
import { loadCaop2025Topology, outlinePathsForCompany, outlinePathsOf } from "./outlinePaths.js";

const leiria = { latitude: 39.74362, longitude: -8.80705 };

describe("the CAOP outline of the places map", () => {
  it("draws every concelho of the CAOP edition and the borders between distritos", async () => {
    const topology = await loadCaop2025Topology();
    const paths = outlinePathsOf(topology, projectFromCompany(leiria));

    expect(paths.concelhos.size).toBe(308);
    expect(paths.concelhos.get("1009")).toMatch(/^M-?[\d.]+ -?[\d.]+ L/);
    expect(paths.distritos).toMatch(/^M-?[\d.]+ -?[\d.]+ L/);
  });

  it("reuses the generated paths for a company location", async () => {
    const topology = await loadCaop2025Topology();

    expect(outlinePathsForCompany(topology, leiria)).toBe(
      outlinePathsForCompany(topology, { ...leiria }),
    );
  });
});
