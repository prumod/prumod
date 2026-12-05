import { sql } from "drizzle-orm";
import type { Database } from "@prumod/db";
import { CompanyLocation } from "../../../domain/CompanyLocation.value.js";

/** The deploy configuration that names the installation's company. */
export type CompanySeed = {
  name: string;
  morada: string;
  locationLabel: string;
  latitude: number;
  longitude: number;
};

/**
 * Creates the installation's company from the deploy configuration, with the default radius and
 * an empty alvará, unless the installation already has one. It never updates an existing company,
 * so a redeploy with other configuration neither duplicates nor moves it. It also gives every
 * access row without a company the installation's company (design #197).
 */
export async function seedCompany(db: Database, seed: CompanySeed) {
  const location = CompanyLocation.make({
    label: seed.locationLabel,
    latitude: seed.latitude,
    longitude: seed.longitude,
  });

  if (seed.name.trim() === "" || seed.morada.trim() === "")
    throw new RangeError("The company needs a name and a morada.");

  await db.execute(sql`
    INSERT INTO company (id, name, morada, location_label, latitude, longitude)
    SELECT ${crypto.randomUUID()}::uuid, ${seed.name.trim()}, ${seed.morada.trim()},
           ${location.value}, ${location.latitude}, ${location.longitude}
    WHERE NOT EXISTS (SELECT 1 FROM company)
  `);

  await db.execute(sql`
    UPDATE user_access SET company_id = (SELECT id FROM company ORDER BY created_at, id LIMIT 1)
    WHERE company_id IS NULL AND EXISTS (SELECT 1 FROM company)
  `);
}
