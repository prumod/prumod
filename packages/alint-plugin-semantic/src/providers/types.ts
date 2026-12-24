import type { ProviderId, SemanticProvider } from "../types";

export interface ProviderDefinition {
  readonly id: ProviderId;
  readonly create: () => SemanticProvider;
}
