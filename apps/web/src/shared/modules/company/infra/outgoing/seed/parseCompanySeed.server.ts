import { z } from "zod";
import type { CompanySeed } from "./seedCompany.server.js";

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
