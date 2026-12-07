/** The reasons a run can fail with: the ones its state machine produces. */
export type CollectionRunFailureReason =
  | "feedUnavailable"
  | "anuncioUnavailable"
  | "anuncioUnreadable";

export type CollectionOutcome =
  | { readonly outcome: "ok"; readonly publicationDate: string }
  | {
      readonly outcome: "failed";
      readonly publicationDate: string;
      readonly reason: CollectionRunFailureReason;
    };

/**
 * Where one run of the recolha stands. A run starts on today's Lisbon date, is listed once the feed
 * names its publication date, and finishes with a result. Only a finished run may record «ok».
 */
export type CollectionRun =
  | { readonly phase: "started"; readonly today: string }
  | { readonly phase: "listed"; readonly publicationDate: string }
  | { readonly phase: "finished"; readonly result: CollectionOutcome };

export type CollectionRunEvent =
  | { readonly type: "feedUnavailable" }
  | { readonly type: "listed"; readonly publicationDate: string }
  | {
      readonly type: "collected";
      /** Items the source could not fetch this time; they stay unrecorded. */
      readonly unavailableItems: number;
      /** The distinct `lastError` codes of the date's «por ler» items. */
      readonly porLerReasons: readonly (string | null)[];
    };

export const CollectionRun = {
  start(today: string): CollectionRun {
    return { phase: "started", today };
  },

  /**
   * The run's next phase. Every empreitada anúncio is merged, so a «por ler» item, whatever its
   * reason, means the source's format changed or the database refused the data: the date fails
   * until the item is read again (#310). An event the phase does not accept is a broken invariant
   * and throws.
   */
  next(run: CollectionRun, event: CollectionRunEvent): CollectionRun {
    if (run.phase === "started" && event.type === "feedUnavailable")
      return finished({ outcome: "failed", publicationDate: run.today, reason: "feedUnavailable" });

    if (run.phase === "started" && event.type === "listed")
      return { phase: "listed", publicationDate: event.publicationDate };

    if (run.phase === "listed" && event.type === "collected") {
      const { publicationDate } = run;

      if (event.unavailableItems > 0)
        return finished({ outcome: "failed", publicationDate, reason: "anuncioUnavailable" });

      if (event.porLerReasons.length > 0)
        return finished({ outcome: "failed", publicationDate, reason: "anuncioUnreadable" });

      return finished({ outcome: "ok", publicationDate });
    }

    throw new Error(`A ${run.phase} collection run cannot take the ${event.type} event`);
  },
};

function finished(result: CollectionOutcome): CollectionRun {
  return { phase: "finished", result };
}
