import type { Result } from "@prumod/shared/model";
import type {
  ActionCallOutput,
  RefusalReason,
  Step,
} from "../../../../../../shared/actions/actions.js";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type { CommentException } from "./comment.useCase.js";
import type { CommentInputDto } from "./comment.schema.js";

/** The comment's lotes or places, as the step names them. Only a comment has targets. */
function targetsText(item: ContextItem) {
  if (item.content.kind !== "comment") return "";

  const { targets } = item.content;
  const count = targets.ids.length;

  if (targets.kind === "lotes") return count === 1 ? "1 lote" : `${count} lotes`;

  return count === 1 ? "1 local" : `${count} locais`;
}

function reasonOf(exception: CommentException): RefusalReason {
  return exception.match({
    InvalidContextText: (): RefusalReason => "invalidInput",
    CommentTargetNotFound: (): RefusalReason => "notFound",
    CommentTargetOutsideRadius: (): RefusalReason => "outsideRadius",
  });
}

function refusedStep(input: CommentInputDto, exception: CommentException): Step {
  return {
    action: "comment",
    input,
    outcome: "refused",
    reason: reasonOf(exception),
    effect: exception.message,
  };
}

/** Writes the Portuguese step and the model's result for the outcome of a `comment` call. */
export function presentComment(
  input: CommentInputDto,
  outcome: Result<ContextItem, CommentException>,
): ActionCallOutput {
  if (!outcome.isOk) {
    const step = refusedStep(input, outcome.error);

    return {
      step,
      result: {
        outcome: step.outcome,
        reason: reasonOf(outcome.error),
        effect: step.effect,
      },
    };
  }

  const item = outcome.value;

  const step: Step = {
    action: "comment",
    input,
    outcome: "applied",
    effect: `Comentário guardado no contexto por enviar, sobre ${targetsText(item)}.`,
  };

  return {
    step,
    result: {
      outcome: step.outcome,
      effect: step.effect,
      commentId: item.id,
      author: item.author,
    },
  };
}
