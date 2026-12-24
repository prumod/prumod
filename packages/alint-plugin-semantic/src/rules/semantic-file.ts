import type { ProviderResolver } from "../registry";
import { createWholeFileRule } from "./whole-file";

export const createSemanticFileRule = (resolve: ProviderResolver) => createWholeFileRule(resolve);
