import { err, Exception, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type {
  CitableConcurso,
  GetCitableConcursoUseCase,
} from "../../../../../../shared/modules/discovery/discovery.js";
import { CitationSource, type InvalidCitationTarget } from "../../domain/CitationSource.value.js";
import { Citation, type InvalidCitationExcerpt } from "../../domain/Citation.value.js";
import { ContextItem } from "../../domain/ContextItem.entity.js";
import type { InvalidContextText } from "../../domain/exceptions/invalidContextText.exception.js";
import { ExcerptNotInField } from "../../domain/exceptions/excerptNotInField.exception.js";
import { sinkOf } from "../contextSink.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { ContextActionContext } from "../requestContextItems.js";
import type { CiteInputDto } from "./cite.schema.js";

export class CitationTargetNotFound extends Exception("CitationTargetNotFound")<{
  message: string;
}> {
  constructor() {
    super({ message: "O concurso ou o lote indicado não existe." });
  }
}

const OUTSIDE_RADIUS_MESSAGES = {
  concurso: "O concurso está fora do raio de pesquisa da empresa.",
  lote: "O lote está fora do raio de pesquisa da empresa.",
} as const;

export class CitationOutsideRadius extends Exception("CitationOutsideRadius")<{ message: string }> {
  constructor(target: keyof typeof OUTSIDE_RADIUS_MESSAGES) {
    super({ message: OUTSIDE_RADIUS_MESSAGES[target] });
  }
}

export type CiteException =
  | CitationTargetNotFound
  | CitationOutsideRadius
  | ExcerptNotInField
  | InvalidCitationExcerpt
  | InvalidCitationTarget
  | InvalidContextText;

type Target = {
  readonly anuncioId: string;
  readonly loteId: string | null;
  readonly fieldText: string | null;
};

function targetOf(concurso: CitableConcurso, input: CiteInputDto): Target | undefined {
  const current = concurso.anuncios.find((anuncio) => anuncio.isCurrent);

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
      const anuncio = concurso.anuncios.find((each) => each.id === input.anuncioId && each.altera);

      return anuncio === undefined
        ? undefined
        : { anuncioId: anuncio.id, loteId: null, fieldText: anuncio.descricaoAlteracoes };
    }
  }
}

export class CiteUseCase {
  constructor(
    private readonly dependencies: {
      contexts: ContextItemRepository;
      concursos: GetCitableConcursoUseCase;
      newId: () => string;
    },
  ) {}

  async execute(
    context: ContextActionContext<Company>,
    input: CiteInputDto,
  ): Promise<Result<ContextItem, CiteException>> {
    const item = await this.prepare(context, input);

    if (!item.isOk) return item;

    await sinkOf(context, this.dependencies.contexts).add(item.value);

    return item;
  }

  async prepare(
    context: ActionContext<Company>,
    input: CiteInputDto,
  ): Promise<Result<ContextItem, CiteException>> {
    const read = await this.dependencies.concursos.execute(context, input.concursoId);

    if (!read.isOk) {
      return err(
        read.error.match({
          ConcursoNotFound: () => new CitationTargetNotFound(),
          ConcursoOutsideRadius: () => new CitationOutsideRadius("concurso"),
        }),
      );
    }

    const concurso = read.value;

    if (concurso.outsideLotes.some((lote) => lote.id === input.loteId))
      return err(new CitationOutsideRadius("lote"));

    const target = targetOf(concurso, input);

    if (target === undefined) return err(new CitationTargetNotFound());

    const source = CitationSource.make.result({
      field: input.field,
      concursoId: concurso.id,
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

    return item;
  }
}
