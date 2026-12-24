import { createAuth } from "@prumod/auth";
import { getRequest } from "@tanstack/react-start/server";
import { getDb } from "./services.js";
import { ENV } from "./env.server.js";
import { readConfig } from "./config.server.js";
import { requestLog } from "./shared/observability/observability.js";

export function getRuntime() {
  const config = readConfig(ENV);
  const db = getDb();

  return { config, db, auth: createAuth(config.auth, db, requestLog(getRequest())) };
}
