import { err, ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type {
  ActionContext,
  ActionInputPayload,
  RefusalReason,
  Step,
} from "../../../../actions/actions.js";
import { ComparisonSizeOutOfRange } from "../../domain/exceptions/comparisonSizeOutOfRange.exception.js";
import { LotesNotListed } from "../../domain/exceptions/lotesNotListed.exception.js";
import type { ComparisonLoteNotFound } from "../../domain/exceptions/comparisonLoteNotFound.exception.js";
import type { ComparisonLoteOutsideRadius } from "../../domain/exceptions/comparisonLoteOutsideRadius.exception.js";
import type { ConcursoNotFound } from "../../domain/exceptions/concursoNotFound.exception.js";
import type { ConcursoOutsideRadius } from "../../domain/exceptions/concursoOutsideRadius.exception.js";
import { DiscoveryView, type FiltersPatch } from "../../domain/DiscoveryView.value.js";
import { LoteComparison } from "../../domain/LoteComparison.value.js";
import type { LoteList } from "../../domain/loteList.js";
import { isValorInverted } from "../../domain/ValorFilter.js";
import type { CompanyArea } from "../../domain/searchArea.js";
import type { GetComparisonUseCase } from "../getComparison/getComparison.useCase.js";
import type { GetConcursoUseCase } from "../getConcurso/getConcurso.useCase.js";
import {
  filterNameRefusal,
  resolveCategorias,
  resolveEntidades,
  resolvePlaces,
  type FilterNameException,
} from "../filterNames.js";
import type { ListLotesUseCase } from "../listLotes/listLotes.useCase.js";
import { presentGetConcurso } from "../concursoSummary.mapper.js";
import { presentListingSummary } from "../listingSummary.mapper.js";
import {
  presentClearFiltersEffect,
  presentClearSelectionEffect,
  presentCloseComparisonEffect,
  presentCloseConcursoEffect,
  presentCompareLotesEffect,
  presentComparisonRows,
  presentComparisonSizeEffect,
  presentFilterByPlacesEffect,
  presentListingCount,
  presentOpenConcursoEffect,
  presentOpenScreenEffect,
  presentSelectLotesEffect,
  presentSetFiltersEffect,
  presentSetSortEffect,
  presentUnlistedLotesEffect,
  presentValorNotAppliedEffect,
} from "./changeView.mapper.js";
import type {
  CompareLotesInputDto,
  FilterByPlacesInputDto,
  OpenConcursoInputDto,
  SelectLotesInputDto,
  SetFiltersInputDto,
  ViewAction,
} from "./changeView.schema.js";

export type ViewActionContext<TCompany extends CompanyArea = CompanyArea> =
  ActionContext<TCompany> & {
    readonly view: DiscoveryView;
  };

export type ChangeViewOutput = {
  readonly view: DiscoveryView;
  readonly step: Step;
  readonly result: ActionInputPayload;
};

export type ViewActionException =
  | FilterNameException
  | LotesNotListed
  | ComparisonSizeOutOfRange
  | ConcursoNotFound
  | ConcursoOutsideRadius
  | ComparisonLoteNotFound
  | ComparisonLoteOutsideRadius;

export type ChangeViewDependencies = {
  readonly listLotes: ListLotesUseCase;
  readonly getComparison: GetComparisonUseCase;
  readonly getConcurso: GetConcursoUseCase;
  readonly places: PlaceCatalogue;
};

function changesListing(action: ViewAction): boolean {
  switch (action.name) {
    case "setFilters":
    case "clearFilters":
    case "filterByPlaces":
    case "setSort":
      return true;
    default:
      return false;
  }
}

function listedLoteIdsOf(list: LoteList): readonly string[] {
  return list.groups.flatMap((group) => group.lotes.map((lote) => lote.id));
}

export function refusedViewOutput(
  view: DiscoveryView,
  action: ViewAction,
  exception: ViewActionException,
): ChangeViewOutput {
  const refusal = (reason: RefusalReason, effect: string): ChangeViewOutput => ({
    view,
    step: { action: action.name, input: action.input, outcome: "refused", reason, effect },
    result: { outcome: "refused", reason, effect },
  });

  return exception.match({
    UnknownFilterName: (e) => {
      const { reason, effect } = filterNameRefusal(e);

      return refusal(reason, effect);
    },
    AmbiguousFilterName: (e) => {
      const { reason, effect } = filterNameRefusal(e);

      return refusal(reason, effect);
    },
    FilterNameOutsideRadius: (e) => {
      const { reason, effect } = filterNameRefusal(e);

      return refusal(reason, effect);
    },
    LotesNotListed: (e) => {
      const output = refusal("notListed", e.message);

      return {
        ...output,
        result: { ...output.result, unlistedLoteIds: [...e.unlistedLoteIds] },
      };
    },
    ComparisonSizeOutOfRange: (e) => refusal("comparisonSize", e.message),
    ConcursoNotFound: (e) => refusal("notFound", e.message),
    ConcursoOutsideRadius: (e) => refusal("outsideRadius", e.message),
    ComparisonLoteNotFound: (e) => refusal("notFound", e.message),
    ComparisonLoteOutsideRadius: (e) => refusal("outsideRadius", e.message),
  });
}

export class ChangeViewUseCase {
  constructor(private readonly dependencies: ChangeViewDependencies) {}

  async execute<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    action: ViewAction,
  ): Promise<Result<ChangeViewOutput, ViewActionException>> {
    const changed = await this.apply(context, action);

    if (!changed.isOk) return err(changed.error);

    if (!changesListing(action)) return ok(changed.value);

    return ok(
      this.prune(
        changed.value,
        await this.listingOf(context, changed.value.view),
        context.company.radius,
        action,
      ),
    );
  }

  private async listingOf<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    view: DiscoveryView,
  ): Promise<LoteList> {
    const result = await this.dependencies.listLotes.execute(
      { company: context.company, now: context.now },
      DiscoveryView.listing(view),
    );

    return result.match({ ok: (value) => value, err: (error: never) => error });
  }

  private async apply<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    action: ViewAction,
  ): Promise<Result<ChangeViewOutput, ViewActionException>> {
    switch (action.name) {
      case "selectLotes":
        return this.selectLotes(context, action.input);

      case "clearSelection": {
        const view = DiscoveryView.clearSelection(context.view, action.input.target);
        const effect = presentClearSelectionEffect(action.input);

        return ok({
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect },
        });
      }

      case "setFilters":
        return this.setFilters(context, action.input);

      case "clearFilters": {
        const view = DiscoveryView.clearFilters(context.view);
        const effect = presentClearFiltersEffect();

        return ok({
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect },
        });
      }

      case "filterByPlaces":
        return this.filterByPlaces(context, action.input);

      case "setSort": {
        const view = DiscoveryView.withSort(context.view, action.input.sort);
        const effect = presentSetSortEffect(action.input);

        return ok({
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect },
        });
      }

      case "openConcurso":
        return this.openConcurso(context, action.input);

      case "closeConcurso": {
        const view = DiscoveryView.closeConcurso(context.view);
        const effect = presentCloseConcursoEffect();

        return ok({
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect },
        });
      }

      case "openScreen": {
        const effect = presentOpenScreenEffect(action.input);

        return ok({
          view: context.view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect, screen: action.input.screen },
        });
      }

      case "compareLotes":
        return this.compareLotes(context, action.input);

      case "closeComparison": {
        const view = DiscoveryView.closeComparison(context.view);
        const effect = presentCloseComparisonEffect();

        return ok({
          view,
          step: { action: action.name, input: action.input, outcome: "applied", effect },
          result: { outcome: "applied", effect },
        });
      }
    }
  }

  private async setFilters<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: SetFiltersInputDto,
  ): Promise<Result<ChangeViewOutput, ViewActionException>> {
    const { entidades, categorias, ...others } = input;

    const resolvedCategorias = resolveCategorias(categorias ?? [], context.company);

    if (!resolvedCategorias.isOk) return err(resolvedCategorias.error);

    const patch: FiltersPatch =
      categorias === undefined ? others : { ...others, categorias: resolvedCategorias.value };

    const entidadeIds = await this.entidadeIdsNamed(context, patch, entidades);

    if (!entidadeIds.isOk) return err(entidadeIds.error);

    const view = DiscoveryView.withFilters(
      context.view,
      { ...patch, ...entidadeIds.value },
      context.company.radius,
    );

    const presented = presentSetFiltersEffect(input, context.company.radius);

    return ok({
      view,
      step: { action: "setFilters", input, ...presented },
      result: { ...presented },
    });
  }

  private async entidadeIdsNamed<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    patch: FiltersPatch,
    names: readonly string[] | undefined,
  ): Promise<Result<{ readonly entidadeIds?: readonly string[] }, FilterNameException>> {
    if (names === undefined) return ok({});

    if (names.length === 0) return ok({ entidadeIds: [] });

    const offered = await this.listingOf(
      context,
      DiscoveryView.withFilters(context.view, patch, context.company.radius),
    );

    return resolveEntidades(names, offered.entidadeOptions).match({
      ok: (entidadeIds) => ok({ entidadeIds }),
      err: (exception) => err(exception),
    });
  }

  private filterByPlaces<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: FilterByPlacesInputDto,
  ): Result<ChangeViewOutput, ViewActionException> {
    const resolved = resolvePlaces(input.places, this.dependencies.places, context.company);

    if (!resolved.isOk) return err(resolved.error);

    const effect = presentFilterByPlacesEffect(input);

    return ok({
      view: DiscoveryView.filterByPlaces(context.view, resolved.value),
      step: { action: "filterByPlaces", input, outcome: "applied", effect },
      result: { outcome: "applied", effect },
    });
  }

  private async openConcurso<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: OpenConcursoInputDto,
  ): Promise<Result<ChangeViewOutput, ViewActionException>> {
    const listingContext = { company: context.company, now: context.now };
    const outcome = await this.dependencies.getConcurso.execute(listingContext, input.concursoId);

    if (!outcome.isOk) return err(outcome.error);

    const list = await this.listingOf(context, context.view);

    const listed = list.groups.some((group) => group.concursoId === input.concursoId);
    const view = DiscoveryView.openConcurso(context.view, input.concursoId);
    const effect = presentOpenConcursoEffect(outcome.value.titulo);

    return ok({
      view,
      step: { action: "openConcurso", input, outcome: "applied", effect },
      result: {
        ...presentGetConcurso(outcome).result,
        outcome: "applied",
        effect,
        listado: listed,
      },
    });
  }

  private async selectLotes<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: SelectLotesInputDto,
  ): Promise<Result<ChangeViewOutput, ViewActionException>> {
    const list = await this.listingOf(context, context.view);

    const listed = new Set(listedLoteIdsOf(list));
    const unlisted = [...new Set(input.loteIds.filter((id) => !listed.has(id)))];

    if (unlisted.length > 0) {
      return err(
        new LotesNotListed({
          message: presentUnlistedLotesEffect(unlisted),
          unlistedLoteIds: unlisted,
        }),
      );
    }

    const view = DiscoveryView.withLoteSelection(context.view, input.loteIds, input.mode);
    const effect = presentSelectLotesEffect(input);

    return ok({
      view,
      step: { action: "selectLotes", input, outcome: "applied", effect },
      result: { outcome: "applied", effect },
    });
  }

  private async compareLotes<TCompany extends CompanyArea>(
    context: ViewActionContext<TCompany>,
    input: CompareLotesInputDto,
  ): Promise<Result<ChangeViewOutput, ViewActionException>> {
    const comparison = LoteComparison.make.result(input.loteIds);

    if (!comparison.isOk) {
      return err(
        new ComparisonSizeOutOfRange({
          message: presentComparisonSizeEffect(input.loteIds.length),
        }),
      );
    }

    const outcome = await this.dependencies.getComparison.execute(
      { company: context.company, now: context.now },
      comparison.value,
    );

    if (!outcome.isOk) return err(outcome.error);

    const { loteIds } = comparison.value;
    const view = DiscoveryView.withComparison(context.view, loteIds);
    const effect = presentCompareLotesEffect(loteIds.length);

    return ok({
      view,
      step: { action: "compareLotes", input, outcome: "applied", effect },
      result: {
        outcome: "applied",
        effect,
        comparedLoteIds: [...loteIds],
        linhas: presentComparisonRows(outcome.value),
      },
    });
  }

  private prune(
    changed: ChangeViewOutput,
    list: LoteList,
    radiusKm: number,
    action: ViewAction,
  ): ChangeViewOutput {
    const view = DiscoveryView.pruneSelection(changed.view, listedLoteIdsOf(list));
    const valorNote = isValorInverted(view.search.valor) ? presentValorNotAppliedEffect() : "";
    const effect = `${changed.step.effect} → ${presentListingCount(list)}${valorNote}`;

    const requestedDistanceKm = action.name === "setFilters" ? action.input.distanceKm : undefined;

    return {
      view,
      step: { ...changed.step, effect },
      result: {
        ...changed.result,
        ...presentListingSummary(list, radiusKm, requestedDistanceKm),
        effect,
      },
    };
  }
}
