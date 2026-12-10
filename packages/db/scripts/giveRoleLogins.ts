/// <reference types="node" />
import { z } from "zod";
import { createDb } from "../src/index";
import { assistantLoginRoles, giveAssistantLogin, giveRoleLogin } from "../src/roleLogins";

// Run by the deploy (a Command.Exec in packages/infra/alchemy.run.ts) after the migrations, with
// the owner's URL. It prints nothing of the URL or the passwords; Alchemy also masks them in
// any error, because they reach this process as redacted values.
const environment = z
  .object({
    DATABASE_URL: z.string().min(1),
    CAIRN_WEB_PASSWORD: z.string().min(1),
    CAIRN_COLLECTOR_PASSWORD: z.string().min(1),
    // The assistant origin's login for this stage. An empty password means the stage has none.
    ASSISTANT_LOGIN_ROLE: z.enum(assistantLoginRoles),
    CAIRN_ASSISTANT_PASSWORD: z.string(),
  })
  .parse(process.env);

const db = createDb({ DATABASE_URL: environment.DATABASE_URL });

await giveRoleLogin(db, "cairn_web", environment.CAIRN_WEB_PASSWORD);

await giveRoleLogin(db, "cairn_collector", environment.CAIRN_COLLECTOR_PASSWORD);

if (environment.CAIRN_ASSISTANT_PASSWORD !== "")
  await giveAssistantLogin(
    db,
    environment.ASSISTANT_LOGIN_ROLE,
    environment.CAIRN_ASSISTANT_PASSWORD,
  );

console.log("The program roles can sign in.");
