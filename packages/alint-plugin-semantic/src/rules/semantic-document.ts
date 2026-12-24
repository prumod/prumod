import type { ProviderResolver } from "../registry";
import { createWholeFileRule } from "./whole-file";

export const createSemanticDocumentRule = (resolve: ProviderResolver) =>
  createWholeFileRule(resolve);
