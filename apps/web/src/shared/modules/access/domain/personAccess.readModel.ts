import type { Access } from "./Access.entity.js";

/** A person with their access, as the repository lists them for the administrator. */
export type PersonAccessReadModel = {
  userId: string;
  name: string;
  email: string;
  access: Access;
};
