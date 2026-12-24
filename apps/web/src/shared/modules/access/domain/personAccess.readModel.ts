import type { Access } from "./Access.entity.js";

export type PersonAccessReadModel = {
  userId: string;
  name: string;
  email: string;
  access: Access;
};
