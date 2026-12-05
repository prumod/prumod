// The access feature's public root. Server modules import the domain from here; the feature's
// use cases import the domain files directly. The AccessRepository interface is in the access
// server module (server/modules/access/access.ts), next to its adapters.
export {
  Access,
  AccessRefusal,
  accessStatuses,
  type AccessRefusalReason,
  type AccessStatus,
} from "./domain/access.entity.js";

export type { SignedInPerson } from "./useCases/getMyAccess/getMyAccess.useCase.js";
