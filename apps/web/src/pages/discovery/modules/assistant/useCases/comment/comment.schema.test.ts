import { describe, expect, it } from "vitest";
import { editContextItemInputSchema } from "../editContextItem/editContextItem.schema.js";
import { commentInputSchema } from "./comment.schema.js";

const OVER_LIMIT_MESSAGE = "O comentário pode ter no máximo 2 000 caracteres.";

describe("commentInputSchema", () => {
  it("accepts place ids that the place filter accepts", () => {
    const parsed = commentInputSchema.safeParse({
      placeIds: ["1003", "pais:todo", "100301:porIdentificar"],
      text: "Ok",
    });

    expect(parsed.success).toBe(true);
  });

  it("refuses a place id longer than the place filter allows", () => {
    const parsed = commentInputSchema.safeParse({
      placeIds: ["a".repeat(500_000)],
      text: "Ok",
    });

    expect(parsed.success).toBe(false);
  });

  it("refuses a place id with characters no place id has", () => {
    const parsed = commentInputSchema.safeParse({ placeIds: ["<script>"], text: "Ok" });

    expect(parsed.success).toBe(false);
  });

  it("says in Portuguese that a text over 2 000 characters is too long", () => {
    const parsed = commentInputSchema.safeParse({
      placeIds: ["1003"],
      text: "a".repeat(2001),
    });

    expect(parsed.error?.issues[0]?.message).toBe(OVER_LIMIT_MESSAGE);
  });
});

describe("editContextItemInputSchema", () => {
  it("says in Portuguese that a text over 2 000 characters is too long", () => {
    const parsed = editContextItemInputSchema.safeParse({
      id: crypto.randomUUID(),
      text: "a".repeat(2001),
    });

    expect(parsed.error?.issues[0]?.message).toBe(OVER_LIMIT_MESSAGE);
  });
});
