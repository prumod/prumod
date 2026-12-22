import { randomBytes } from "node:crypto";

/**
 * The header Cloudflare would add for a client of its own, with an address no other caller of the
 * test Worker has. The request limits count per address, so without it every browser and sign-in of
 * the suite would share one client's caps.
 */
export function ownClientAddress() {
  const suffix = randomBytes(8).toString("hex").match(/.{4}/g)!.join(":");

  return { "CF-Connecting-IP": "2001:db8:0:0:" + suffix };
}
