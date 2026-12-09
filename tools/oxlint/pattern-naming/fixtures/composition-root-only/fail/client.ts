import { SqlCompanyClient } from "./client.adapter";

export function bad() {
  return new SqlCompanyClient();
}
