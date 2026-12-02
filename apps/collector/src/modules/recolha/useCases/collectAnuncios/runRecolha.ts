import { collectionFailedEvent } from "../../domain/collectionFailed.event";
import type { CollectAnunciosUseCase } from "./collectAnuncios.useCase";

/**
 * Runs one recolha and reports a failed one as the `collection_failed` event. Returns the process
 * exit code: 0 after a successful run, 1 after a failed one. An error it does not expect is
 * reported as `unexpected`, with its class name and SQLSTATE only, and never thrown on: its
 * message can quote anúncio content and SQL parameters.
 */
export async function runRecolha(
  collect: CollectAnunciosUseCase,
  log: (line: string) => void,
): Promise<number> {
  let result;

  try {
    result = await collect.execute();
  } catch (error) {
    log(collectionFailedEvent("unexpected", error instanceof Error ? error : null));

    return 1;
  }

  if (result.outcome === "ok") return 0;

  log(collectionFailedEvent(result.reason));

  return 1;
}
