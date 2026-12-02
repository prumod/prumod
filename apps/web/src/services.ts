import { type Database, createDb } from "@prumod/db";

import { ENV } from "./env.server";

export function getDb(): Database {
  return createDb(ENV);
}
