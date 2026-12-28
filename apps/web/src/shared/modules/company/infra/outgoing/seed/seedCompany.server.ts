import { sql } from "drizzle-orm";
import type { Database } from "@prumod/db";
import { CompanyLocation } from "../../../domain/CompanyLocation.value.js";

export type CompanySeed = {
  name: string;
  morada: string;
  locationLabel: string;
  latitude: number;
  longitude: number;
};

const companySeedLock = sql`select pg_advisory_xact_lock(hashtext('company.seed'))`;

export async function seedCompany(db: Database, seed: CompanySeed) {
  const location = CompanyLocation.make({
    label: seed.locationLabel,
    latitude: seed.latitude,
    longitude: seed.longitude,
  });

  if (seed.name.trim() === "" || seed.morada.trim() === "")
    throw new RangeError("The company needs a name and a morada.");

  await db.batch([
    db.execute(companySeedLock),
    db.execute(sql`
      INSERT INTO company (id, name, morada, location_label, latitude, longitude)
      SELECT ${crypto.randomUUID()}::uuid, ${seed.name.trim()}, ${seed.morada.trim()},
             ${location.value}, ${location.latitude}, ${location.longitude}
      WHERE NOT EXISTS (SELECT 1 FROM company)
    `),
    db.execute(sql`
      UPDATE user_access SET company_id = (SELECT id FROM company ORDER BY created_at, id LIMIT 1)
      WHERE company_id IS NULL AND EXISTS (SELECT 1 FROM company)
    `),
  ]);
}
