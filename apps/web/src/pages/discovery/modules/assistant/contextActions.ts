import type { ActionContext, ActionEntry } from "../../../../shared/actions/actions.js";
import type { Company } from "../../../../shared/modules/company/company.js";
import { presentCite } from "./useCases/cite/cite.mapper.js";
import { citeInputSchema, type CiteInputDto } from "./useCases/cite/cite.schema.js";
import type { CiteUseCase } from "./useCases/cite/cite.useCase.js";
import { presentComment } from "./useCases/comment/comment.mapper.js";
import { commentInputSchema, type CommentInputDto } from "./useCases/comment/comment.schema.js";
import type { CommentUseCase } from "./useCases/comment/comment.useCase.js";

/** Registers the context actions for the shared ActionCatalogue: `comment` and `cite`. */
export function contextActions(
  comment: CommentUseCase,
  cite: CiteUseCase,
): readonly ActionEntry<ActionContext<Company>, unknown>[] {
  const commentEntry: ActionEntry<ActionContext<Company>, CommentInputDto> = {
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

  const citeEntry: ActionEntry<ActionContext<Company>, CiteInputDto> = {
    name: "cite",
    kind: "context",
    description:
      "Cita um excerto (até 1 000 caracteres) de um campo de um concurso dentro do raio: titulo, entidade, plataforma, texto, descricaoAlteracoes ou obra. O excerto tem de estar no campo. A obra leva loteId; a descricaoAlteracoes leva anuncioId. Com uma nota opcional de até 2 000 caracteres. A citação fica no contexto por enviar da pessoa, para ela a rever; não altera dados.",
    inputSchema: citeInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return presentCite(input, await cite.execute(context, input));
    },
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
  return [commentEntry, citeEntry].map(
    (entry) => entry as ActionEntry<ActionContext<Company>, unknown>,
  );
}
