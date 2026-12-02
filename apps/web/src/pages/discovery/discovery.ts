// The discovery feature's public entry, framework-free: the listing, the radius rule and the text
// of its table. The Drizzle repository is in discovery.server.ts.
export type { BoundingBox } from "./domain/boundingBox.js";

export type { CandidateLote, LotePlaceKind } from "./domain/candidateLote.js";

export { Distance } from "./domain/distance.valueObject.js";

export { defaultSearch, filterEstados, normaliseEstados, sorts } from "./domain/discoverySearch.js";

export { discoverySearchSchema } from "./useCases/listLotes/discoverySearch.schema.functions.js";

export type { DateRange, DiscoverySearch, FilterEstado, Sort } from "./domain/discoverySearch.js";

export { DiscoveryView } from "./domain/discoveryView.valueObject.js";

export type { FiltersPatch } from "./domain/discoveryView.valueObject.js";

export type { Estado } from "./domain/estado.js";

export type { ConcursoGroup, ListedLote, LoteList, LoteWarning } from "./domain/loteList.js";

export type { LoteTable } from "./domain/loteList.presenter.js";

export { formatCount, formatEuros, presentLoteList } from "./domain/loteList.presenter.js";

export { RadiusFilter } from "./domain/radius.filter.js";

export type { SearchArea } from "./domain/searchArea.js";

export { InMemoryLoteRepository } from "./infra/lote.repository.fake.js";

export type { ListLotesContext } from "./useCases/listLotes/listLotes.useCase.js";

export { ListLotesUseCase } from "./useCases/listLotes/listLotes.useCase.js";

export type { LoteRepository, Narrowing } from "./useCases/listLotes/lote.repository.js";

export type { SearchProfile, SearchProfileView } from "./domain/searchProfile.js";

export { presentSearchProfile } from "./domain/searchProfile.js";
