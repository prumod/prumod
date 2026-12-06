import type { ActionContext, ActionEntry } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import { presentComment } from "./comment.mapper.js";
import { commentInputSchema, type CommentInputDto } from "./comment.schema.js";
import type { CommentUseCase } from "./comment.useCase.js";

/** Registers the context actions for the shared ActionCatalogue; slice 23 adds `comment`. */
export function contextActions(
  comment: CommentUseCase,
): readonly ActionEntry<ActionContext<Company>, unknown>[] {
  const entry: ActionEntry<ActionContext<Company>, CommentInputDto> = {
    name: "comment",
    kind: "context",
    description:
      "Comenta lotes (loteIds) ou locais (placeIds) dentro do raio da empresa, com um texto de 0 a 2 000 caracteres. O comentário fica no contexto por enviar da pessoa, para ela o rever; não altera dados.",
    inputSchema: commentInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return presentComment(input, await comment.execute(context, input));
    },
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
  return [entry as ActionEntry<ActionContext<Company>, unknown>];
}
