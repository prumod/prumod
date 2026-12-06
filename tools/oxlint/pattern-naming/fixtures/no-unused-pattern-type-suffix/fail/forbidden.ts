export type ConcursoAggregate = { readonly id: string };

export interface AccessPolicy {
  allow(): boolean;
}

export type CollectionFailedDomainEvent = { readonly reason: string };
