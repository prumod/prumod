import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const companyTable = pgTable(
  "company",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 200 }).notNull(),
    morada: varchar("morada", { length: 500 }).notNull(),
    locationLabel: varchar("location_label", { length: 100 }).notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    radiusKm: smallint("radius_km").notNull().default(50),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("company_latitude_range", sql`${table.latitude} BETWEEN -90 AND 90`),
    check("company_longitude_range", sql`${table.longitude} BETWEEN -180 AND 180`),
    check("company_radius_km_range", sql`${table.radiusKm} BETWEEN 1 AND 200`),
  ],
);

export const companyAlvaraTable = pgTable(
  "company_alvara",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => companyTable.id, { onDelete: "cascade" }),
    subcategoria: text("subcategoria").notNull(),
    classe: smallint("classe").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.companyId, table.subcategoria] }),
    check("company_alvara_classe_range", sql`${table.classe} BETWEEN 1 AND 9`),
  ],
);
