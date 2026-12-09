import type { PlaceCatalogue } from "@prumod/shared/places";
import { DataChange } from "../../../../actions/actions.js";
import type { ActionContext, RefusalReason, Step } from "../../../../actions/actions.js";
import { categoriaOfLote, cpvCategoriaOf } from "../../domain/loteCategoria.js";
import type { LoteCategoria } from "../../domain/loteCategoria.js";
import { RadiusFilter } from "../../domain/RadiusFilter.js";
import type { CompanyArea } from "../../domain/searchArea.js";
import type { LoteRepository } from "../../repos/lote/lote.repository.js";
import type { LoteCategoriaRepository } from "../../repos/loteCategoria/loteCategoria.repository.js";
import {
  presentCategoriaReset,
  presentCategoriaSet,
  presentLoteNotFound,
  presentLoteOutsideRadius,
  presentNoManualCategoria,
  presentSameManualCategoria,
} from "./setLoteCategoria.mapper.js";
import type { SetLoteCategoriaInputDto } from "./setLoteCategoria.schema.js";

export type SetLoteCategoriaOutput = { readonly step: Step };

/**
 * Sets the company's own categoria of a lote, or removes it («Repor categoria do CPV») so the lote
 * shows the CPV one again. Only the company's record changes: the public lote and every other
 * company's list stay as they were. A lote outside the radius is refused before the company's old
 * categoria is read, so the DataChange never shows an outside lote's categoria (design A31).
 */
export class SetLoteCategoriaUseCase {
  constructor(
    private readonly dependencies: {
      lotes: LoteRepository;
      categorias: LoteCategoriaRepository;
      places: PlaceCatalogue;
    },
  ) {}

  async execute(
    context: ActionContext<CompanyArea>,
    input: SetLoteCategoriaInputDto,
  ): Promise<SetLoteCategoriaOutput> {
    const { lotes, categorias, places } = this.dependencies;
    const { company, actor } = context;

    const refused = (reason: RefusalReason, effect: string): SetLoteCategoriaOutput => ({
      step: { action: "setLoteCategoria", input, outcome: "refused", reason, effect },
    });

    const lote = await lotes.findLote(input.loteId);

    if (lote === null) return refused("notFound", presentLoteNotFound());

    if (!new RadiusFilter(company, places).admits(lote))
      return refused("outsideRadius", presentLoteOutsideRadius(company.radius));

    const manual = await categorias.find(company.id, lote.id);
    const before = categoriaOfLote({ categoriaCpv: lote.categoriaCpv, categoriaManual: manual });
    const name = { numero: lote.numero, titulo: lote.concurso.titulo };

    const applied = (after: LoteCategoria, effect: string): SetLoteCategoriaOutput => ({
      step: {
        action: "setLoteCategoria",
        input,
        outcome: "applied",
        effect,
        dataChanges: [
          DataChange.make({
            entity: "lote",
            entityId: lote.id,
            field: "categoria",
            oldValue: before,
            newValue: after,
          }),
        ],
      },
    });

    if (input.categoria === null) {
      if (manual === null) return refused("nothingToChange", presentNoManualCategoria());

      await categorias.remove(company.id, lote.id);

      const cpv = cpvCategoriaOf(lote);

      return applied(cpv, presentCategoriaReset(name, cpv.categoria));
    }

    if (manual === input.categoria)
      return refused("nothingToChange", presentSameManualCategoria(input.categoria));

    await categorias.set({
      companyId: company.id,
      loteId: lote.id,
      categoria: input.categoria,
      setBy: actor,
    });

    return applied(
      { categoria: input.categoria, origem: "manual" },
      presentCategoriaSet(name, input.categoria),
    );
  }
}
