import type { PlaceCatalogue } from "@prumod/shared/places";
import { DataChange } from "../../../../actions/actions.js";
import type { ActionContext, RefusalReason, Step } from "../../../../actions/actions.js";
import { categoriaOfLote, cpvCategoriaOf } from "../../domain/loteCategoria.js";
import { categoriaFilterLabel } from "../../domain/loteFormat.js";
import type { LoteCategoria } from "../../domain/loteCategoria.js";
import { RadiusFilter } from "../../domain/RadiusFilter.js";
import type { CompanyArea } from "../../domain/searchArea.js";
import type { LoteRepository } from "../../repos/lote/lote.repository.js";
import type { LoteCategoriaRepository } from "../../repos/loteCategoria/loteCategoria.repository.js";
import {
  presentCategoriaReset,
  presentCategoriaResetPending,
  presentCategoriaSet,
  presentCategoriaSetPending,
  presentLoteNotFound,
  presentLoteOutsideRadius,
  presentNoManualCategoria,
  presentSameManualCategoria,
} from "./setLoteCategoria.mapper.js";
import type { SetLoteCategoriaInputDto } from "./setLoteCategoria.schema.js";

export type SetLoteCategoriaOutput = { readonly step: Step };

/** What a call would do: the step that describes it, and the write that applies it. */
type CategoriaPlan = { readonly step: Step; readonly write?: () => Promise<void> };

const ORIGIN_TEXT = { manual: "manual", cpv: "CPV" } as const;

function categoriaText({ categoria, origem }: LoteCategoria) {
  return { text: categoriaFilterLabel(categoria), origin: ORIGIN_TEXT[origem] };
}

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
    const { step, write } = await this.plan(context, input, "applied");

    if (write !== undefined) await write();

    return { step };
  }

  /** What `execute` would do with this input, with nothing written (the assistant's «Confirmar?»). */
  async preview(
    context: ActionContext<CompanyArea>,
    input: SetLoteCategoriaInputDto,
  ): Promise<Step> {
    return (await this.plan(context, input, "awaitingConfirmation")).step;
  }

  private async plan(
    context: ActionContext<CompanyArea>,
    input: SetLoteCategoriaInputDto,
    outcome: "applied" | "awaitingConfirmation",
  ): Promise<CategoriaPlan> {
    const { lotes, categorias, places } = this.dependencies;
    const { company, actor } = context;

    const refused = (reason: RefusalReason, effect: string): CategoriaPlan => ({
      step: { action: "setLoteCategoria", input, outcome: "refused", reason, effect },
    });

    const lote = await lotes.findLote(input.loteId);

    if (lote === null) return refused("notFound", presentLoteNotFound());

    if (!new RadiusFilter(company, places).admits(lote))
      return refused("outsideRadius", presentLoteOutsideRadius(company.radius));

    const manual = await categorias.find(company.id, lote.id);
    const before = categoriaOfLote({ categoriaCpv: lote.categoriaCpv, categoriaManual: manual });
    const name = { numero: lote.numero, titulo: lote.concurso.titulo };

    const planned = (
      after: LoteCategoria,
      effect: { applied: string; pending: string },
      write: () => Promise<void>,
    ): CategoriaPlan => ({
      write,
      step: {
        action: "setLoteCategoria",
        input,
        outcome,
        effect: outcome === "applied" ? effect.applied : effect.pending,
        dataChanges: [
          DataChange.make({
            entity: "lote",
            entityId: lote.id,
            field: "categoria",
            oldValue: before,
            newValue: after,
            label: "categoria",
            from: categoriaText(before),
            to: categoriaText(after),
          }),
        ],
      },
    });

    if (input.categoria === null) {
      if (manual === null) return refused("nothingToChange", presentNoManualCategoria());

      const cpv = cpvCategoriaOf(lote);

      return planned(
        cpv,
        {
          applied: presentCategoriaReset(name, cpv.categoria),
          pending: presentCategoriaResetPending(name, cpv.categoria),
        },
        () => categorias.remove(company.id, lote.id),
      );
    }

    const chosen = input.categoria;

    if (manual === chosen) return refused("nothingToChange", presentSameManualCategoria(chosen));

    return planned(
      { categoria: chosen, origem: "manual" },
      {
        applied: presentCategoriaSet(name, chosen),
        pending: presentCategoriaSetPending(name, chosen),
      },
      () =>
        categorias.set({
          companyId: company.id,
          loteId: lote.id,
          categoria: chosen,
          setBy: actor,
        }),
    );
  }
}
