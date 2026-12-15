// The access module's public entry, framework-free: the Access entity, the signed-in person, the
// repository interface and its in-memory adapter.
export {
  Access,
  accessStatuses,
  CannotChangeOwnAccess,
  type AccessChangeRefusal,
  type AccessStatus,
} from "./domain/Access.entity.js";

export { AdministratorRequired } from "./domain/exceptions/administratorRequired.exception.js";

export type { SignedInPerson } from "./domain/SignedInPerson.js";

export type { PersonAccessReadModel } from "./domain/personAccess.readModel.js";

export type { AccessRepository } from "./repos/access/access.repository.js";

export { InMemoryAccessRepositorySpy } from "./repos/access/InMemoryAccessRepositorySpy.js";

export {
  ChangeAccessUseCase,
  type ChangeAccessRefusal,
} from "./useCases/changeAccess/changeAccess.useCase.js";

export { GetMyAccessUseCase } from "./useCases/getMyAccess/getMyAccess.useCase.js";

export {
  SignInAsGuestUseCase,
  type SignInAsGuestInputDto,
} from "./useCases/signInAsGuest/signInAsGuest.useCase.js";

export { ListPeopleUseCase } from "./useCases/listPeople/listPeople.useCase.js";
