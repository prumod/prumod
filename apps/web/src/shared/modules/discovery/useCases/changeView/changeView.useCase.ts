import type { ActionContext, ActionInputPayload, Step } from "../../../../actions/actions.js";
import { DiscoveryView } from "../../domain/DiscoveryView.value.js";
import { LoteComparison } from "../../domain/LoteComparison.value.js";
import type { LoteList } from "../../domain/loteList.js";
import type { CompanyArea } from "../../domain/searchArea.js";
import type { GetComparisonUseCase } from "../getComparison/getComparison.useCase.js";
import type { ListLotesUseCase } from "../listLotes/listLotes.useCase.js";
import {
  presentClearSelectionEffect,
  presentCloseComparisonEffect,
  presentCompareLotesEffect,
  presentComparisonRefusalEffect,
  presentComparisonSizeEffect,
  presentListingCount,
  presentSelectLotesEffect,
  presentSetFiltersEffect,
  presentUnlistedLotesEffect,
} from "./changeView.mapper.js";
import type { CompareLotesInputDto, SelectLotesInputDto, ViewAction } from "./changeView.schema.js";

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
    const changed = await this.apply(context, action);

    if (DiscoveryView.sameListing(changed.view, context.view)) return changed;

    return this.listAndPrune(context, changed);
  }

  private async apply<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    action: ViewAction,
  ): Promise<ChangeViewOutput> {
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

  private async listAndPrune<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    changed: ChangeViewOutput,
  ): Promise<ChangeViewOutput> {
    const list = await this.dependencies.listLotes.execute(
      { company: context.company, now: context.now },
      DiscoveryView.listing(changed.view),
    );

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
