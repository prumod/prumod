/// <reference types="node" />
import { z } from "zod";
import { accountCounts, deleteAccounts } from "../src/deleteAccounts";
import { createDb } from "../src/index";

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
