import { err, Exception, ok, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type {
  CitableConcurso,
  GetCitableConcursoUseCase,
} from "../../../../../../shared/modules/discovery/discovery.js";
import { CitationSource, type InvalidCitationTarget } from "../../domain/CitationSource.value.js";
import { Citation, type InvalidCitationExcerpt } from "../../domain/Citation.value.js";
import { ContextItem, type InvalidContextText } from "../../domain/ContextItem.entity.js";
import { ExcerptNotInField } from "../../domain/exceptions/excerptNotInField.exception.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { CiteInputDto } from "./cite.schema.js";

/**
 * Returned when the concurso does not exist, or the lote or the alteração the input names is not
 * one of its own. Its message never repeats what was typed.
 */
export class CitationTargetNotFound extends Exception("CitationTargetNotFound")<{
  message: string;
}> {
  constructor() {
    super({ message: "O concurso ou o lote indicado não existe." });
  }
}

/** Returned when the concurso is outside the company's radius. It names no data of the concurso. */
export class CitationOutsideRadius extends Exception("CitationOutsideRadius")<{ message: string }> {
  constructor() {
    super({ message: "O concurso está fora do raio de pesquisa da empresa." });
  }
}

export type CiteException =
  | CitationTargetNotFound
  | CitationOutsideRadius
  | ExcerptNotInField
  | InvalidCitationExcerpt
  | InvalidCitationTarget
  | InvalidContextText;

/** Where a field's text and its anúncio and lote come from, once the input names them. */
type Target = {
  readonly anuncioId: string;
  readonly loteId: string | null;
  readonly fieldText: string | null;
};

function targetOf(concurso: CitableConcurso, input: CiteInputDto): Target | undefined {
  const current = concurso.anuncios.find((anuncio) => anuncio.isCurrent);

  // Concurso fields record the current anúncio, the one the consulta shows (design «Concurso and its lotes»).
  const ofConcurso = (fieldText: string | null): Target | undefined =>
    current === undefined ? undefined : { anuncioId: current.id, loteId: null, fieldText };

  switch (input.field) {
    case "titulo":
      return ofConcurso(concurso.titulo);
    case "entidade":
      return ofConcurso(concurso.entidade);
    case "plataforma":
      return ofConcurso(concurso.plataforma);
    case "texto":
      return ofConcurso(concurso.texto);
    case "obra": {
      const lote = concurso.lotes.find((each) => each.id === input.loteId);

      return lote === undefined || current === undefined
        ? undefined
        : { anuncioId: current.id, loteId: lote.id, fieldText: lote.obra };
    }

    case "descricaoAlteracoes": {
      // Only an alteração gives a descrição das alterações; an original anúncio gives none.
      const anuncio = concurso.anuncios.find((each) => each.id === input.anuncioId && each.altera);

      return anuncio === undefined
        ? undefined
        : { anuncioId: anuncio.id, loteId: null, fieldText: anuncio.descricaoAlteracoes };
    }
  }
}

/**
 * Keeps an excerpt of a concurso's data as context for the assistant, with a note and its origin.
 * The company's radius is the only limit: the concurso must be inside it. The excerpt must be part
 * of the field's text, which the server reads itself. Nothing reaches the assistant until the
 * person sends it.
 */
export class CiteUseCase {
  constructor(
    private readonly dependencies: {
      contexts: ContextItemRepository;
      concursos: GetCitableConcursoUseCase;
      newId: () => string;
    },
  ) {}

  async execute(
    context: ActionContext<Company>,
    input: CiteInputDto,
  ): Promise<Result<ContextItem, CiteException>> {
    const read = await this.dependencies.concursos.execute(context, input.concursoId);

    if (read.outcome === "notFound") return err(new CitationTargetNotFound());

    if (read.outcome === "outsideRadius") return err(new CitationOutsideRadius());

    // A lote of this concurso that the radius leaves outside is refused as outside, not as unknown.
    if (read.concurso.outsideLotes.some((lote) => lote.id === input.loteId))
      return err(new CitationOutsideRadius());

    const target = targetOf(read.concurso, input);

    if (target === undefined) return err(new CitationTargetNotFound());

    const source = CitationSource.make.result({
      field: input.field,
      concursoId: read.concurso.id,
      anuncioId: target.anuncioId,
      loteId: target.loteId,
    });

    if (!source.isOk) return err(source.error);

    const citation = Citation.make.result({ source: source.value, excerpt: input.excerpt });

    if (!citation.isOk) return err(citation.error);

    if (!Citation.inField(citation.value, target.fieldText)) return err(new ExcerptNotInField());

    const item = ContextItem.citation({
      id: this.dependencies.newId(),
      companyId: context.company.id,
      ownerUserId: context.actor.userId,
      author: context.actor.kind,
      note: input.note ?? "",
      citation: citation.value,
      now: context.now,
    });

    if (!item.isOk) return err(item.error);

    await this.dependencies.contexts.add(item.value);

    return ok(item.value);
  }
}
