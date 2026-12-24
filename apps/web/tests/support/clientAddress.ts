import { randomBytes } from "node:crypto";

export function ownClientAddress() {
  const suffix = randomBytes(8).toString("hex").match(/.{4}/g)!.join(":");

  return { "CF-Connecting-IP": "2001:db8:0:0:" + suffix };
}
