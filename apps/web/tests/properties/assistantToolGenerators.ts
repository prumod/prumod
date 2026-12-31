import { categorias } from "@prumod/shared/categorias";
import fc from "fast-check";
import type { ActionInputPayload, ActionInputValue } from "../../src/shared/actions/actions.js";
import { CITABLE_FIELDS } from "../../src/pages/discovery/modules/assistant/assistant.js";
import {
  filterEstados,
  screens,
  selectionModes,
  selectionTargets,
  sorts,
} from "../../src/shared/modules/discovery/discovery.js";

export type KnownIds = {
  readonly concursoIds: readonly string[];
  readonly loteIds: readonly string[];
  readonly placeIds: readonly string[];
  readonly titles: readonly string[];
};

export type ToolCall = { readonly action: string; readonly input: ActionInputPayload };

export interface ToolInputGenerators {
  readonly [action: string]: fc.Arbitrary<ActionInputPayload>;
}

const junkScalar: fc.Arbitrary<ActionInputValue> = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.double(),
  fc.boolean(),
  fc.constant(null),
);

const junkValue: fc.Arbitrary<ActionInputValue> = fc.oneof(
  junkScalar,
  fc.array(junkScalar, { maxLength: 4 }),
  fc.dictionary(fc.string({ maxLength: 12 }), junkScalar, { maxKeys: 4 }),
);

export const junkInputArbitrary: fc.Arbitrary<ActionInputPayload> = fc.dictionary(
  fc.string({ maxLength: 12 }),
  junkValue,
);

const optional = <T>(model: { readonly [K in keyof T]: fc.Arbitrary<T[K]> }) =>
  fc.record(model, { requiredKeys: [] });

export function toolInputGenerators(known: KnownIds): ToolInputGenerators {
  const oneOfKnown = (values: readonly string[]) => fc.constantFrom(...values);
  const concursoId = fc.oneof({ arbitrary: oneOfKnown(known.concursoIds), weight: 4 }, fc.uuid());
  const loteId = fc.oneof({ arbitrary: oneOfKnown(known.loteIds), weight: 4 }, fc.uuid());
  const loteIds = fc.array(loteId, { minLength: 1, maxLength: 4 });
  const place = fc.oneof(oneOfKnown(known.placeIds), fc.string({ maxLength: 16 }));
  const places = fc.array(place, { maxLength: 3 });
  const title = fc.oneof(oneOfKnown(known.titles), fc.string({ minLength: 1, maxLength: 32 }));
  const text = fc.string({ maxLength: 32 });

  const categoriaId = fc.constantFrom(...categorias.map((categoria) => categoria.id));

  const date = fc.constantFrom("2026-01-01", "2026-12-02", "2026-12-31");
  const dateRange = optional({ from: date, to: date });
  const euros = fc.nat({ max: 1_000_000 });

  const filters = {
    distanceKm: fc.integer({ min: 1, max: 2000 }),
    publicationDate: dateRange,
    deadline: dateRange,
    estado: fc.subarray([...filterEstados]),
    valor: optional({ min: euros, max: euros }),
    entidades: fc.array(text, { maxLength: 2 }),
    categorias: fc.array(categoriaId, { maxLength: 2 }),
  };

  return {
    searchLotes: optional({ ...filters, places, sort: fc.constantFrom(...sorts) }),
    selectLotes: fc.record({ mode: fc.constantFrom(...selectionModes), loteIds }),
    clearSelection: fc.record({ target: fc.constantFrom(...selectionTargets) }),
    compareLotes: fc.record({ loteIds }),
    closeComparison: fc.constant({}),
    setFilters: optional(filters),
    clearFilters: fc.constant({}),
    filterByPlaces: fc.record({ places }),
    setSort: fc.record({ sort: fc.constantFrom(...sorts) }),
    openConcurso: fc.record({ concursoId }),
    closeConcurso: fc.constant({}),
    openScreen: fc.record({ screen: fc.constantFrom(...screens) }),
    getConcurso: fc.record({ concursoId }),
    findConcurso: fc.record({ name: title }),
    comment: fc.oneof(fc.record({ text, loteIds }), fc.record({ text, placeIds: places })),
    cite: fc.record(
      {
        concursoId,
        field: fc.constantFrom(...CITABLE_FIELDS),
        excerpt: title,
        loteId,
        note: text,
      },
      { requiredKeys: ["concursoId", "field", "excerpt"] },
    ),
    updateCompanyProfile: optional({
      name: title,
      morada: title,
      radiusKm: fc.integer({ min: 1, max: 200 }),
      alvara: fc.constant([]),
    }),
    setLoteCategoria: fc.record({ loteId, categoria: fc.option(categoriaId) }),
  };
}

export function assertGeneratorsComplete(
  actionNames: readonly string[],
  generators: ToolInputGenerators,
): void {
  const missing = actionNames.filter((name) => !Object.hasOwn(generators, name));
  const extra = Object.keys(generators).filter((name) => !actionNames.includes(name));

  if (missing.length > 0 || extra.length > 0) {
    throw new Error(
      `Tool generator catalogue mismatch. Missing: ${missing.join(", ") || "none"}. Extra: ${extra.join(", ") || "none"}.`,
    );
  }
}

export function toolCallArbitrary(generators: ToolInputGenerators): fc.Arbitrary<ToolCall> {
  const names = Object.keys(generators);
  const action = fc.constantFrom(...names);

  return fc.oneof(
    {
      weight: 7,
      arbitrary: action.chain((name) =>
        generators[name]!.map((input) => ({ action: name, input })),
      ),
    },
    { weight: 2, arbitrary: fc.record({ action, input: junkInputArbitrary }) },
    {
      weight: 1,
      arbitrary: fc.record({ action: fc.string({ maxLength: 24 }), input: junkInputArbitrary }),
    },
  );
}
