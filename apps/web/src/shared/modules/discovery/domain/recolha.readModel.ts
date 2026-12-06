import type { RecolhaRun } from "@prumod/shared/recolha";

/** The latest run of one publication date, as the collector wrote it. A date with no run has no row. */
export type RecolhaReadModel = RecolhaRun & { readonly publicationDate: string };
