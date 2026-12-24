import type { CollectionRunFailureReason } from "../../domain/collectionRun";
import { collectionFailedEvent } from "../../domain/collectionFailed";
import type { CollectAnunciosUseCase } from "./collectAnuncios.useCase";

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
