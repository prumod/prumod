/// <reference types="node" />
import { z } from "zod";
import { createDb } from "../src/index";
import { assistantLoginRoles, giveAssistantLogin, giveRoleLogin } from "../src/roleLogins";

const environment = z
  .object({
    DATABASE_URL: z.string().min(1),
    CAIRN_WEB_PASSWORD: z.string().min(1),
    CAIRN_COLLECTOR_PASSWORD: z.string(),
    CAIRN_BACKUP_PASSWORD: z.string(),
    ASSISTANT_LOGIN_ROLE: z.string(),
    CAIRN_ASSISTANT_PASSWORD: z.string(),
  })
  .parse(process.env);

const db = createDb({ DATABASE_URL: environment.DATABASE_URL });

await giveRoleLogin(db, "cairn_web", environment.CAIRN_WEB_PASSWORD);

if (environment.CAIRN_COLLECTOR_PASSWORD !== "")
  await giveRoleLogin(db, "cairn_collector", environment.CAIRN_COLLECTOR_PASSWORD);

if (environment.CAIRN_BACKUP_PASSWORD !== "")
  await giveRoleLogin(db, "cairn_backup", environment.CAIRN_BACKUP_PASSWORD);

if (environment.CAIRN_ASSISTANT_PASSWORD !== "")
  await giveAssistantLogin(
    db,
    z.enum(assistantLoginRoles).parse(environment.ASSISTANT_LOGIN_ROLE),
    environment.CAIRN_ASSISTANT_PASSWORD,
  );

console.log("The program roles can sign in.");
