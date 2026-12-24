import type { ProviderRegistry } from "../registry";
import type { ProviderId } from "../types";
import { createCloudflareProvider } from "./cloudflare";
import { SemanticProviderError } from "./errors";
import { createOpenRouterProvider } from "./openrouter";
import { createTypeSafeProvider } from "./typesafe";

export type Environment = Readonly<Partial<Record<string, string>>>;

const requireCredential = (env: Environment, name: string, provider: ProviderId): string => {
  const value = env[name]?.trim();

  if (value === undefined || value === "") {
    throw new SemanticProviderError({
      provider,
      kind: "missing-credentials",
      retryable: false,
      message: `Set ${name} to use the "${provider}" semantic provider.`,
    });
  }

  return value;
};

const optionalSetting = (env: Environment, name: string): string | undefined => {
  const value = env[name]?.trim();

  return value === undefined || value === "" ? undefined : value;
};

export const createBuiltInProviders = (env: Environment): ProviderRegistry => ({
  openrouter: {
    id: "openrouter",
    create: () =>
      createOpenRouterProvider({
        apiKey: requireCredential(env, "OPENROUTER_API_KEY", "openrouter"),
        apiUrl: optionalSetting(env, "OPENROUTER_API_URL"),
      }),
  },
  typesafe: {
    id: "typesafe",
    create: () =>
      createTypeSafeProvider({
        apiKey: requireCredential(env, "TYPESAFE_API_KEY", "typesafe"),
        apiUrl: optionalSetting(env, "TYPESAFE_API_URL"),
      }),
  },
  cloudflare: {
    id: "cloudflare",
    create: () =>
      createCloudflareProvider({
        accountId: requireCredential(env, "CLOUDFLARE_ACCOUNT_ID", "cloudflare"),
        apiKey: requireCredential(env, "CLOUDFLARE_API_TOKEN", "cloudflare"),
        gatewayId: optionalSetting(env, "CLOUDFLARE_AI_GATEWAY_ID"),
        apiUrl: optionalSetting(env, "CLOUDFLARE_API_URL"),
      }),
  },
});
