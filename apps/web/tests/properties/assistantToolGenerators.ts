import fc from "fast-check";
import type { ActionInputPayload } from "../../src/shared/actions/actions.js";

export const assistantToolActionNames = [
  "searchLotes",
  "selectLotes",
  "clearSelection",
  "compareLotes",
  "closeComparison",
  "setFilters",
  "clearFilters",
  "filterByPlaces",
  "setSort",
  "openConcurso",
  "closeConcurso",
  "openScreen",
  "getConcurso",
  "findConcurso",
  "comment",
  "cite",
  "updateCompanyProfile",
  "setLoteCategoria",
] as const;

const text = fc.string({ maxLength: 32 });
const ids = fc.array(fc.uuid(), { maxLength: 4 });
const junkValue = fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null));

export const junkInputArbitrary = fc.dictionary(
  fc.string({ maxLength: 12 }),
  junkValue,
) satisfies fc.Arbitrary<ActionInputPayload>;

const generators = {
  searchLotes: fc.record({ name: text }),
  selectLotes: fc.record({ mode: fc.constantFrom("replace", "add", "remove"), loteIds: ids }),
  clearSelection: fc.record({ target: fc.constantFrom("lotes", "places") }),
  compareLotes: fc.record({ loteIds: ids }),
  closeComparison: fc.record({}),
  setFilters: fc.record({}),
  clearFilters: fc.record({}),
  filterByPlaces: fc.record({ places: fc.array(text, { maxLength: 3 }) }),
  setSort: fc.record({ sort: fc.constantFrom("publicationDate", "deadline") }),
  openConcurso: fc.record({ concursoId: fc.uuid() }),
  closeConcurso: fc.record({}),
  openScreen: fc.record({ screen: fc.constantFrom("descoberta", "empresa") }),
  getConcurso: fc.record({ concursoId: fc.uuid() }),
  findConcurso: fc.record({ name: text }),
  comment: fc.record({ text, loteIds: ids }),
  cite: fc.record({ excerpt: text, loteId: fc.uuid() }),
  updateCompanyProfile: fc.record({ name: text }),
  setLoteCategoria: fc.record({ loteId: fc.uuid(), categoria: fc.option(text) }),
} satisfies Record<(typeof assistantToolActionNames)[number], fc.Arbitrary<ActionInputPayload>>;

export const toolInputGenerators = generators;

export function toolInputArbitrary(action: string): fc.Arbitrary<ActionInputPayload> {
  const knownAction = assistantToolActionNames.find((name) => name === action);

  return knownAction === undefined ? junkInputArbitrary : generators[knownAction];
}

export function toolCallArbitrary(): fc.Arbitrary<{
  readonly action: string;
  readonly input: ActionInputPayload;
}> {
  return fc
    .constantFrom(...assistantToolActionNames)
    .chain((action) => toolInputArbitrary(action).map((input) => ({ action, input })));
}

export function assertGeneratorsComplete(actionNames: readonly string[]): void {
  const expected = new Set(actionNames);
  const actual = new Set(Object.keys(generators));
  const missing = actionNames.filter((name) => !actual.has(name));
  const extra = Object.keys(generators).filter((name) => !expected.has(name));

  if (missing.length > 0 || extra.length > 0) {
    throw new Error(
      `Tool generator catalogue mismatch. Missing: ${missing.join(", ") || "none"}. Extra: ${extra.join(", ") || "none"}.`,
    );
  }
}
