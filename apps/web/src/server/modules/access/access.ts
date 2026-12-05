// The access module's public entry, framework-free: the repository interface and its in-memory
// adapter. The access entity is in the access feature (pages/access/access.ts).
export type { AccessRepository, PersonAccess } from "./repos/access/access.repository.js";

export { InMemoryAccessRepository } from "./repos/access/InMemoryAccessRepository.js";
