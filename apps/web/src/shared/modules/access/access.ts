// The access module's public entry, framework-free: the Access entity, the signed-in person, the
// repository interface and its in-memory adapter.
export {
  Access,
  AccessRefusal,
  accessStatuses,
  type AccessRefusalReason,
  type AccessStatus,
} from "./domain/Access.entity.js";

export type { SignedInPerson } from "./domain/SignedInPerson.js";

export type { PersonAccessReadModel } from "./domain/personAccess.readModel.js";

export type { AccessRepository } from "./repos/access/access.repository.js";

export { InMemoryAccessRepositorySpy } from "./repos/access/InMemoryAccessRepositorySpy.js";
