import type { PlaceCatalogue } from "@prumod/shared/places";
import type {
  ActionContext,
  ActionInputPayload,
  RefusalReason,
  Step,
} from "../../../../actions/actions.js";
import { DiscoveryView } from "../../domain/DiscoveryView.value.js";
import { LoteComparison } from "../../domain/LoteComparison.value.js";
import type { LoteList } from "../../domain/loteList.js";
import { containsPlace } from "../../domain/placeSelection.js";
import type { CompanyArea } from "../../domain/searchArea.js";
import type { GetComparisonUseCase } from "../getComparison/getComparison.useCase.js";
import type { GetConcursoUseCase } from "../getConcurso/getConcurso.useCase.js";
import type { ListLotesUseCase } from "../listLotes/listLotes.useCase.js";
import {
  presentClearFiltersEffect,
  presentClearSelectionEffect,
  presentCloseComparisonEffect,
  presentCloseConcursoEffect,
  presentCompareLotesEffect,
  presentComparisonRefusalEffect,
  presentComparisonSizeEffect,
  presentFilterByPlacesEffect,
  presentListingCount,
  presentOpenConcursoEffect,
  presentOpenConcursoRefusalEffect,
  presentOpenScreenEffect,
  presentPlaceOutsideRadiusEffect,
  presentSelectLotesEffect,
  presentSetFiltersEffect,
  presentSetSortEffect,
  presentUnknownPlaceEffect,
  presentUnlistedLotesEffect,
} from "./changeView.mapper.js";
import type {
  CompareLotesInputDto,
  FilterByPlacesInputDto,
  OpenConcursoInputDto,
  SelectLotesInputDto,
  ViewAction,
} from "./changeView.schema.js";

/** Context for a discovery view action: the shared action context plus the current DiscoveryView. */
export type ViewActionContext<TCompany extends CompanyArea = CompanyArea> =
  ActionContext<TCompany> & {
    readonly view: DiscoveryView;
  };

/** Output of one view action: the new view, the recorded step, and structured data for the model. */
export type ChangeViewOutput = {
  readonly view: DiscoveryView;
  readonly step: Step;
  readonly result: ActionInputPayload;
};

export type ChangeViewDependencies = {
  readonly listLotes: ListLotesUseCase;
  readonly getComparison: GetComparisonUseCase;
  /** Reads a concurso inside the radius, for `openConcurso`. */
  readonly getConcurso: GetConcursoUseCase;
  readonly places: PlaceCatalogue;
};

function listedLoteIdsOf(list: LoteList): readonly string[] {
  return list.groups.flatMap((group) => group.lotes.map((lote) => lote.id));
}

/**
 * The one use case of the discovery view actions (design «View actions: one use case»): each case
 * of the `switch` calls its `DiscoveryView` transition and does its own check; then, only when the
 * filters or the sort changed, the common end lists the new search and prunes the lote selection.
 */
export class ChangeViewUseCase {
  constructor(private readonly dependencies: ChangeViewDependencies) {}

  async execute<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    action: ViewAction,
  ): Promise<ChangeViewOutput> {
    const { list, ...changed } = await this.apply(context, action);

    if (list === undefined && DiscoveryView.sameListing(changed.view, context.view)) return changed;

    return this.prune(changed, list ?? (await this.listingOf(context, changed.view)));
  }

  private listingOf<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    view: DiscoveryView,
  ): Promise<LoteList> {
    return this.dependencies.listLotes.execute(
      { company: context.company, now: context.now },
      DiscoveryView.listing(view),
    );
  }

  /** What one action did; `list` is the listing of the new view when the action had to read it already. */
  private async apply<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    action: ViewAction,
  ): Promise<ChangeViewOutput & { readonly list?: LoteList }> {
    switch (action.name) {
      case "selectLotes":
        return this.selectLotes(context, action.input);

      case "clearSelection": {
        const view = DiscoveryView.clearSelection(context.view, action.input.target);
        const effect = presentClearSelectionEffect(action.input);

        return {
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: {
            outcome: "applied",
            effect,
            selectedLoteIds: [...view.selection.loteIds],
            selectedPlaceIds: [...view.selection.placeIds],
          },
        };
      }

      case "setFilters": {
        const view = DiscoveryView.withFilters(context.view, action.input, context.company.radius);
        const presented = presentSetFiltersEffect(action.input, context.company.radius);

        return {
          view,
          step: { action: action.name, input: action.input, ...presented },
          result: { ...presented, selectedLoteIds: [...view.selection.loteIds] },
        };
      }

      case "clearFilters": {
        const view = DiscoveryView.clearFilters(context.view);
        const effect = presentClearFiltersEffect();

        return {
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect, selectedLoteIds: [...view.selection.loteIds] },
        };
      }

      case "filterByPlaces":
        return this.filterByPlaces(context, action.input);

      case "setSort": {
        const view = DiscoveryView.withSort(context.view, action.input.sort);
        const effect = presentSetSortEffect(action.input);

        return {
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect, selectedLoteIds: [...view.selection.loteIds] },
        };
      }

      case "openConcurso":
        return this.openConcurso(context, action.input);

      case "closeConcurso": {
        const view = DiscoveryView.closeConcurso(context.view);
        const effect = presentCloseConcursoEffect();

        return {
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect },
        };
      }

      case "openScreen": {
        const effect = presentOpenScreenEffect(action.input);

        return {
          view: context.view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect, screen: action.input.screen },
        };
      }

      case "compareLotes":
        return this.compareLotes(context, action.input);

      case "closeComparison": {
        const view = DiscoveryView.closeComparison(context.view);
        const effect = presentCloseComparisonEffect();

        return {
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect },
        };
      }
    }
  }

  /** A refusal that leaves the view as it was. */
  private refused(
    context: ViewActionContext,
    action: ViewAction,
    reason: RefusalReason,
    effect: string,
  ): ChangeViewOutput {
    return {
      view: context.view,
      step: { action: action.name, input: action.input, outcome: "refused", reason, effect },
      result: { outcome: "refused", reason, effect },
    };
  }

  /**
   * Replaces the place filter with places inside the radius; the places the person has selected
   * are emptied by the transition (PRD rule 2). A place the catalogue does not have, or one outside
   * the radius, refuses the whole call. The listing of the new filter, which holds the places
   * inside the radius, is read once and is the one the common end prunes the selection with.
   */
  private async filterByPlaces<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: FilterByPlacesInputDto,
  ): Promise<ChangeViewOutput & { readonly list?: LoteList }> {
    const view = DiscoveryView.filterByPlaces(context.view, input.placeIds);
    const effect = presentFilterByPlacesEffect(input);

    const applied: ChangeViewOutput = {
      view,
      step: { action: "filterByPlaces", input, outcome: "applied", effect },
      result: { outcome: "applied", effect },
    };

    if (input.placeIds.length === 0) return applied;

    const list = await this.listingOf(context, view);
    const refused = input.placeIds.find((id) => !containsPlace(list.placeTree, id));

    if (refused === undefined) return { ...applied, list };

    // A special leaf's id is its place's code plus «:todo» or «:porIdentificar»; «pais:todo» is the root.
    const [code = ""] = refused.split(":");
    const known = code === "pais" || this.dependencies.places.get(code) !== undefined;
    const action: ViewAction = { name: "filterByPlaces", input };

    return known
      ? this.refused(
          context,
          action,
          "outsideRadius",
          presentPlaceOutsideRadiusEffect(refused, context.company.radius),
        )
      : this.refused(context, action, "invalidInput", presentUnknownPlaceEffect(refused));
  }

  /**
   * Opens a concurso that the radius admits. The listing's filters do not limit it (PRD rule 5):
   * a concurso the table does not list opens all the same, and the result says so.
   */
  private async openConcurso<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: OpenConcursoInputDto,
  ): Promise<ChangeViewOutput> {
    const listingContext = { company: context.company, now: context.now };
    const outcome = await this.dependencies.getConcurso.execute(listingContext, input.concursoId);

    if (outcome.outcome === "refused") {
      return this.refused(
        context,
        { name: "openConcurso", input },
        outcome.reason,
        presentOpenConcursoRefusalEffect(outcome.reason, outcome.radiusKm),
      );
    }

    const list = await this.listingOf(context, context.view);

    const listed = list.groups.some((group) => group.concursoId === input.concursoId);
    const view = DiscoveryView.openConcurso(context.view, input.concursoId);
    const effect = presentOpenConcursoEffect(outcome.concurso.titulo);

    return {
      view,
      step: { action: "openConcurso", input, outcome: "applied", effect },
      result: {
        outcome: "applied",
        effect,
        concursoId: input.concursoId,
        titulo: outcome.concurso.titulo,
        listado: listed,
      },
    };
  }

  /** Only listed lotes can be selected (PRD rule 2): one unlisted id refuses the whole call. */
  private async selectLotes<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: SelectLotesInputDto,
  ): Promise<ChangeViewOutput> {
    const list = await this.dependencies.listLotes.execute(
      { company: context.company, now: context.now },
      DiscoveryView.listing(context.view),
    );

    const listed = new Set(listedLoteIdsOf(list));
    const unlisted = [...new Set(input.loteIds.filter((id) => !listed.has(id)))];

    if (unlisted.length > 0) {
      const effect = presentUnlistedLotesEffect(unlisted);

      return {
        view: context.view,
        step: { action: "selectLotes", input, outcome: "refused", reason: "notListed", effect },
        result: { outcome: "refused", reason: "notListed", effect, unlistedLoteIds: unlisted },
      };
    }

    const view = DiscoveryView.withLoteSelection(context.view, input.loteIds, input.mode);
    const effect = presentSelectLotesEffect(input);

    return {
      view,
      step: { action: "selectLotes", input, outcome: "applied", effect },
      result: { outcome: "applied", effect, selectedLoteIds: [...view.selection.loteIds] },
    };
  }

  /**
   * Opens a comparison of 2 to 4 lotes inside the radius. A size outside 2 to 4 is refused before
   * any read; a lote outside the radius, or one that no longer exists, refuses the whole call. The
   * current filters do not limit it (PRD rule 5), and the person's selection stays (rule 4).
   */
  private async compareLotes<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: CompareLotesInputDto,
  ): Promise<ChangeViewOutput> {
    const comparison = LoteComparison.make.result(input.loteIds);

    if (!comparison.isOk) {
      const effect = presentComparisonSizeEffect(input.loteIds.length);

      return {
        view: context.view,
        step: {
          action: "compareLotes",
          input,
          outcome: "refused",
          reason: "comparisonSize",
          effect,
        },
        result: { outcome: "refused", reason: "comparisonSize", effect },
      };
    }

    const outcome = await this.dependencies.getComparison.execute(
      { company: context.company, now: context.now },
      comparison.value,
    );

    if (outcome.outcome === "refused") {
      const effect = presentComparisonRefusalEffect(outcome.reason, outcome.radiusKm);

      return {
        view: context.view,
        step: { action: "compareLotes", input, outcome: "refused", reason: outcome.reason, effect },
        result: { outcome: "refused", reason: outcome.reason, effect },
      };
    }

    const { loteIds } = comparison.value;
    const view = DiscoveryView.withComparison(context.view, loteIds);
    const effect = presentCompareLotesEffect(loteIds.length);

    return {
      view,
      step: { action: "compareLotes", input, outcome: "applied", effect },
      result: { outcome: "applied", effect, comparedLoteIds: [...loteIds] },
    };
  }

  /** Prunes the selection to the listed lotes and adds the listing summary to the step. */
  private prune(changed: ChangeViewOutput, list: LoteList): ChangeViewOutput {
    const view = DiscoveryView.pruneSelection(changed.view, listedLoteIdsOf(list));
    const effect = `${changed.step.effect} → ${presentListingCount(list)}`;

    return {
      view,
      step: { ...changed.step, effect },
      result: {
        ...changed.result,
        effect,
        totalConcursos: list.groups.length,
        totalLotes: list.count,
        selectedLoteIds: [...view.selection.loteIds],
      },
    };
  }
}
