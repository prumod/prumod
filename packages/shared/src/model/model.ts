// The base classes of the domain model that the web server, the browser and the collector share.
export { Entity } from "./internal/entity";

export { Exception } from "@primitivestack/domain";

export { Value } from "./value";

export { err, ok, Result } from "@primitivestack/core";

export { Spy } from "./internal/spy";

export { WatchedList } from "./internal/watchedList";

export type { ItemKind } from "./internal/watchedList";
