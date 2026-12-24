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

export type CollectionRun =
  | { readonly phase: "started"; readonly today: string }
  | { readonly phase: "listed"; readonly publicationDate: string }
  | { readonly phase: "finished"; readonly result: CollectionOutcome };

export type CollectionRunEvent =
  | { readonly type: "feedUnavailable" }
  | { readonly type: "listed"; readonly publicationDate: string }
  | {
      readonly type: "collected";
      readonly unavailableItems: number;
      readonly porLerReasons: readonly (string | null)[];
    };

export const CollectionRun = {
  start(today: string): CollectionRun {
    return { phase: "started", today };
  },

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
