import { z } from "zod";
import type { CompanySeed } from "./seedCompany.server.js";

// An unset GitHub variable arrives as an empty string, and a number schema would read it as 0: the
// company would be seeded at (0, 0), and the seed is insert-only, so nobody could repair it. Every
// value must be non-empty after trimming, and a coordinate must be a finite number in range.
const text = z.string().trim().min(1);

function degrees(limit: number) {
  return z.string().trim().min(1).transform(Number).pipe(z.number().min(-limit).max(limit));
}

const Configuration = z.object({
  COMPANY_NAME: text,
  COMPANY_MORADA: text,
  COMPANY_LOCATION_LABEL: text,
  COMPANY_LATITUDE: degrees(90),
  COMPANY_LONGITUDE: degrees(180),
});

/** Reads the company from the deploy configuration, or throws when a value is missing or invalid. */
export function parseCompanySeed(
  environment: Readonly<Record<string, string | undefined>>,
): CompanySeed {
  const configuration = Configuration.parse(environment);

  return {
    name: configuration.COMPANY_NAME,
    morada: configuration.COMPANY_MORADA,
    locationLabel: configuration.COMPANY_LOCATION_LABEL,
    latitude: configuration.COMPANY_LATITUDE,
    longitude: configuration.COMPANY_LONGITUDE,
  };
}
