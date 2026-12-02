import { collectionFailedEvent } from "../../domain/collectionFailed.event";
import type { CollectAnunciosUseCase } from "./collectAnuncios.useCase";

/**
 * Runs one recolha and reports a failure as the `collection_failed` event. Returns the process
 * exit code: 0 after a successful run, 1 after a failed one.
 */
export async function runRecolha(
  collect: CollectAnunciosUseCase,
  log: (line: string) => void,
): Promise<number> {
  try {
    const result = await collect.execute();

    if (result.outcome === "ok") return 0;

    log(collectionFailedEvent(result.reason));

    return 1;
  } catch (error) {
    log(collectionFailedEvent("unexpected"));
    throw error;
  }
}
