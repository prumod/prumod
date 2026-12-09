export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export type CandidateReadModel = { readonly id: string };

export type CollectionOutcome = { readonly ok: boolean };
