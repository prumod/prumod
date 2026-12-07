import type { Result } from "@prumod/shared/model";
import type {
  ActionCallOutput,
  RefusalReason,
  Step,
} from "../../../../../../shared/actions/actions.js";
import { citableFieldLabels } from "../../domain/CitationSource.value.js";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type { CiteInputDto } from "./cite.schema.js";
import type { CiteException } from "./cite.useCase.js";

function reasonOf(exception: CiteException): RefusalReason {
  return exception.match({
    CitationTargetNotFound: (): RefusalReason => "notFound",
    CitationOutsideRadius: (): RefusalReason => "outsideRadius",
    ExcerptNotInField: (): RefusalReason => "excerptNotInField",
    InvalidCitationExcerpt: (): RefusalReason => "invalidInput",
    InvalidCitationTarget: (): RefusalReason => "invalidInput",
    InvalidContextText: (): RefusalReason => "invalidInput",
  });
}

/** Writes the Portuguese step and the model's result for the outcome of a `cite` call. */
export function presentCite(
  input: CiteInputDto,
  outcome: Result<ContextItem, CiteException>,
): ActionCallOutput {
  if (!outcome.isOk) {
    const reason = reasonOf(outcome.error);

    const step: Step = {
      action: "cite",
      input,
      outcome: "refused",
      reason,
      effect: outcome.error.message,
    };

    return { step, result: { outcome: step.outcome, reason, effect: step.effect } };
  }

  const item = outcome.value;
  const source = item.content.kind === "citation" ? item.content.citation.source : null;

  const step: Step = {
    action: "cite",
    input,
    outcome: "applied",
    effect: `Excerto guardado no contexto por enviar, de ${source === null ? "" : citableFieldLabels[source.field]}.`,
  };

  return {
    step,
    result: {
      outcome: step.outcome,
      effect: step.effect,
      citationId: item.id,
      author: item.author,
      // Where the excerpt came from, so the assistant can name the anúncio. Never the excerpt or the note.
      source:
        source === null
          ? null
          : {
              concursoId: source.concursoId,
              anuncioId: source.anuncioId,
              field: source.field,
              loteId: source.loteId,
            },
    },
  };
}
