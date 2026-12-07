import type { CollectionRunFailureReason } from "../../domain/collectionRun";
import { collectionFailedEvent } from "../../domain/collectionFailed";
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

  const failed = (reason: CollectionRunFailureReason): number => {
    log(collectionFailedEvent(reason));

    return 1;
  };

  return result.match({
    ok: () => 0,
    err: (exception) =>
      exception.match({
        CollectionFeedUnavailable: () => failed("feedUnavailable"),
        CollectionAnuncioUnavailable: () => failed("anuncioUnavailable"),
        CollectionAnuncioUnreadable: () => failed("anuncioUnreadable"),
      }),
  });
}
