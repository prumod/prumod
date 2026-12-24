import type { RecolhaRun } from "@prumod/shared/recolha";

export type RecolhaReadModel = RecolhaRun & { readonly publicationDate: string };
