/// <reference types="node" />
import { z } from "zod";
import { accountCounts, deleteAccounts } from "../src/deleteAccounts";
import { createDb } from "../src/index";

// One-off, and only with the owner's approval: removes every person from the testing stage's
// database, which keeps no real person's data once it is read-only (docs/how-to/run-company-profile.md,
// «Remove the people from testing»). By default it only prints how many rows each table holds;
// with --delete it deletes them in one batch and prints the counts again. DATABASE_URL is the stage
// owner's URL (cairn_web cannot delete them). It prints nothing of the URL.
//   DATABASE_URL=… bun scripts/deleteAccounts.ts            # dry run: counts only
//   DATABASE_URL=… bun scripts/deleteAccounts.ts --delete   # deletes
const { DATABASE_URL } = z.object({ DATABASE_URL: z.string().min(1) }).parse(process.env);
const confirmed = process.argv.slice(2).includes("--delete");

const db = createDb({ DATABASE_URL });

console.log(JSON.stringify({ event: "accounts_before", ...(await accountCounts(db)) }));

if (!confirmed) {
  console.log("Dry run: nothing was deleted. Run again with --delete to delete these people.");
} else {
  await deleteAccounts(db);
  console.log(JSON.stringify({ event: "accounts_after", ...(await accountCounts(db)) }));
}
