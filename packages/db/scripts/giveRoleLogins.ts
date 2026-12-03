/// <reference types="node" />
import { z } from "zod";
import { createDb } from "../src/index";
import { giveRoleLogin } from "../src/roleLogins";

// Run by the deploy (a Command.Exec in packages/infra/alchemy.run.ts) after the migrations, with
// the owner's URL. It prints nothing of the URL or the passwords; Alchemy also masks them in
// any error, because they reach this process as redacted values.
const environment = z
  .object({
    DATABASE_URL: z.string().min(1),
    CAIRN_WEB_PASSWORD: z.string().min(1),
    CAIRN_COLLECTOR_PASSWORD: z.string().min(1),
  })
  .parse(process.env);

const db = createDb({ DATABASE_URL: environment.DATABASE_URL });

await giveRoleLogin(db, "cairn_web", environment.CAIRN_WEB_PASSWORD);

await giveRoleLogin(db, "cairn_collector", environment.CAIRN_COLLECTOR_PASSWORD);

console.log("cairn_web and cairn_collector can sign in.");
