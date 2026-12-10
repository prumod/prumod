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
    // The assistant origin's login for this stage. Both are set, or neither: the deploy sets them
    // only when the stage has an assistant password.
    ASSISTANT_LOGIN_ROLE: z.enum(assistantLoginRoles).optional(),
    CAIRN_ASSISTANT_PASSWORD: z.string().min(1).optional(),
  })
  .refine(
    (value) => (value.ASSISTANT_LOGIN_ROLE === undefined) === (value.CAIRN_ASSISTANT_PASSWORD === undefined),
    { message: "ASSISTANT_LOGIN_ROLE and CAIRN_ASSISTANT_PASSWORD are set together or not at all." },
  )
  .parse(process.env);

const db = createDb({ DATABASE_URL: environment.DATABASE_URL });

await giveRoleLogin(db, "cairn_web", environment.CAIRN_WEB_PASSWORD);

await giveRoleLogin(db, "cairn_collector", environment.CAIRN_COLLECTOR_PASSWORD);

if (environment.ASSISTANT_LOGIN_ROLE !== undefined && environment.CAIRN_ASSISTANT_PASSWORD !== undefined)
  await giveAssistantLogin(db, environment.ASSISTANT_LOGIN_ROLE, environment.CAIRN_ASSISTANT_PASSWORD);

console.log("The program roles can sign in.");
