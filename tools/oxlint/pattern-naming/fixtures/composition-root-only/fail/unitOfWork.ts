import { SqlUnitOfWork } from "./sqlUnitOfWork";

export function bad() {
  return new SqlUnitOfWork();
}
