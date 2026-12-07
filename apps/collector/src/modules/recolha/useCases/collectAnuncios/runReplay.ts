import { collectionFailedEvent } from "../../domain/collectionFailed";
import type { ReplayUnreadUseCase } from "./replayUnread.useCase";

/**
 * Runs the replay of the «por ler» items and reports it as one content-free JSON line: how many it
 * read, or a `collection_failed` event with the reason. Returns the exit code, 0 only when no item
 * is left «por ler»; an error it does not expect is reported by its class and SQLSTATE alone.
 */
export async function runReplay(
  replay: ReplayUnreadUseCase,
  log: (line: string) => void,
): Promise<number> {
  let result;

  try {
    result = await replay.execute();
  } catch (error) {
    log(collectionFailedEvent("unexpected", error instanceof Error ? error : null));

    return 1;
  }

  return result.match({
    ok: ({ replayed }) => {
      log(JSON.stringify({ event: "replay_done", replayed }));

      return 0;
    },
    err: (exception) =>
      exception.match({
        ReplayAnuncioUnavailable: () => {
          log(collectionFailedEvent("anuncioUnavailable"));

          return 1;
        },
        ReplayAnuncioStillUnread: () => {
          log(collectionFailedEvent("anuncioUnreadable"));

          return 1;
        },
      }),
  });
}
