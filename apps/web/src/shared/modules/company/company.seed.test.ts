import { describe, expect, it } from "vitest";
import { parseCompanySeed } from "./company.server.js";

// Typical test: the deploy configuration is validated before it creates a company that, being
// insert-only, nobody can repair. An unset GitHub variable arrives as an empty string.

const valid = {
  COMPANY_NAME: "Prumod de teste",
  COMPANY_MORADA: "Rua de teste, 1",
  COMPANY_LOCATION_LABEL: "Leiria",
  COMPANY_LATITUDE: "39.7436",
  COMPANY_LONGITUDE: "-8.8071",
};

describe("parseCompanySeed", () => {
  it("reads the company from the configuration", () => {
    // result verification
    expect(parseCompanySeed(valid)).toEqual({
      name: "Prumod de teste",
      morada: "Rua de teste, 1",
      locationLabel: "Leiria",
      latitude: 39.7436,
      longitude: -8.8071,
    });
  });

  it.each(["", "  ", "abc", "NaN", "Infinity", "91", "-90.5"])(
    "refuses the latitude «%s»",
    (latitude) => {
      // result verification
      expect(() => parseCompanySeed({ ...valid, COMPANY_LATITUDE: latitude })).toThrow();
    },
  );

  it.each(["", "  ", "abc", "181", "-180.1"])("refuses the longitude «%s»", (longitude) => {
    // result verification
    expect(() => parseCompanySeed({ ...valid, COMPANY_LONGITUDE: longitude })).toThrow();
  });

  it.each(["COMPANY_NAME", "COMPANY_MORADA", "COMPANY_LOCATION_LABEL"])(
    "refuses an empty or blank %s",
    (name) => {
      // result verification
      expect(() => parseCompanySeed({ ...valid, [name]: "" })).toThrow();
      expect(() => parseCompanySeed({ ...valid, [name]: "   " })).toThrow();
      expect(() => parseCompanySeed({ ...valid, [name]: undefined })).toThrow();
    },
  );

  it("accepts the edges of the globe, which are places", () => {
    // result verification
    expect(
      parseCompanySeed({ ...valid, COMPANY_LATITUDE: "-90", COMPANY_LONGITUDE: "180" }),
    ).toMatchObject({
      latitude: -90,
      longitude: 180,
    });
  });
});
