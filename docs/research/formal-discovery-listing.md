# Formal specification of the discovery listing

Research note, 2026-12-22. Subject: `ListLotesUseCase.execute(context, search)` ([listLotes.useCase.ts](../../apps/web/src/shared/modules/discovery/useCases/listLotes/listLotes.useCase.ts)) together with the narrowing query of `DrizzleLoteRepository.findCandidates` ([DrizzleLoteRepository.server.ts](../../apps/web/src/shared/modules/discovery/repos/lote/DrizzleLoteRepository.server.ts)). The note treats the implementation as a hypothesis about the contract. It states the contract, proves what can be proved by hand, tests the rest on seeded random worlds and on PostgreSQL, and names the assumptions that each guarantee needs.

No mechanised prover was used. Theorems 1 to 5 are hand proofs. Each one is also checked by a seeded property test (H1–H7), and the tests are evidence, not proof. TLA+-style model checking does not fit here: the use case is a pure function of one snapshot and has no interleavings.

## 1. Definitions

**Machine model.** Word-RAM with IEEE-754 doubles. Hash maps (`Map`, `Set`) cost O(1) in expectation, and sorting is comparison-based. Sizes: _n_ candidate lotes, _m_ listed lotes, _g_ listed concursos, _u_ distinct entidades among the candidates, _C_ places in the CAOP 2025 catalogue, _k_ ≤ 50 chosen places, _e_ ≤ 50 chosen entidades.

**Snapshot.** _DB_ is a finite **set** of lotes. Each lote carries its concurso's fields (shared by all lotes of the concurso) and its entidade, plus a partial function _M_(company, lote) → categoria for the manual categorias. A repository returns a sequence, and the contract must not depend on that sequence's order (Theorem 2).

**Predicates** (one per filter, in `domain/*Filter.ts`): radius _R_, distance _D_d_, publication date _P_, deadline _Dl_, estado _Es_, valor _V_, categoria _C_, entidade _En_(E) and place _Pl_(S).

**Applied filters ν(search).** These are what `LoteList.filters` echoes:

- _d\*_ = min(search.distanceKm ?? r, r).
- _C\*_ = search.categorias ∩ offered(alvará).
- _E\*_ = search.entidadeIds ∩ Known. Known holds every entidade in the entidade table, read through `findEntidades` for ids the candidates lack.
- The valor filter applies iff a bound is given and min ≤ max.
- _S\*_ = search.placeIds ∩ ids(T), where T is the place tree.

**Contract (denotational).** Let common(l) = R ∧ D*d\** ∧ P ∧ Dl ∧ Es ∧ V ∧ C\_\*. Then:

- listed = { l ∈ DB | common(l) ∧ En(E\*)(l) ∧ Pl(S\*)(l) }
- placeCount(p) = |{ l | common ∧ En(E\*) ∧ place(l) = p }|. Pl is left out: the place filter does not count against the place tree.
- entidadeCount(x) = |{ l | common ∧ Pl(S\*) ∧ entidade(l) = x }|. En is left out, and each x ∈ E\* also appears, with 0 when it has no lotes.
- The groups partition listed by concurso. They are sorted by the sort key, then by `Intl.Collator("pt-PT")` on título, then by id. Lotes within a group are sorted by numero.
- facts(c) is a function of the **set** of all lotes of concurso c (its siblings), before any filter.

## 2. Theorems

**Theorem 1 (the narrowing refines the filters).** For every lote l with common(l), the SQL narrowing keeps every lote of l's concurso. Hence L(narrowed DB) = L(DB).

_Proof._

- (a) **Box.** R admits a lote with a point iff round½(dist) ≤ r, so dist < r + 0.5 + 10⁻⁶. [`boundingBoxOf`](../../apps/web/src/shared/modules/discovery/domain/boundingBox.ts) bounds the spherical cap of radius r + 1 (line 20), with the longitude half-width asin(sin δ / cos φ) (line 34; Matuschek 2010). A lote without a point passes through `isNull(latitude)` ([line 171](../../apps/web/src/shared/modules/discovery/repos/lote/DrizzleLoteRepository.server.ts)). SQL's three-valued `between` would drop a lote with a latitude and a null longitude, which R admits. `lote_point_check` ([concursos.ts:176](../../packages/db/src/schema/concursos.ts)) rules that row out.
- (b) **Publication dates.** P(l) means from ≤ date ≤ to, which implies from − 1 ≤ date ≤ to + 1 ([listLotes.useCase.ts:68](../../apps/web/src/shared/modules/discovery/useCases/listLotes/listLotes.useCase.ts)). Zero-padded ISO dates compare lexicographically as they do chronologically.
- (c) **Deadline.** The bound is set iff estado ≠ ∅ and «prazo terminado» ∉ estado (line 72). Es(l) holds iff estado(l) ∈ marked ∪ {prazoNaoIndicado}. A null deadline or intenção de cancelamento passes the SQL disjunction. Otherwise estado(l) = aberto, so now < deadline, so deadline > now − 1 day (line 77; SQL at line 207).
- (d) **Siblings.** The semi-join `inArray(concursoId, …)` (line 196) keeps every lote of a selected concurso, subject only to the concurso-level predicates (b) and (c).

Every set the output is built from contains only lotes that pass common. facts reads complete sibling sets by (d). E\* does not depend on the narrowing because of the `findEntidades` fallback (useCase line 182). ∎

The one-day margins in (b) and (c) are slack that soundness does not need. The exact bounds (from, to, now) refine the filters too.

**Theorem 2 (independence from row order).** Assume (concurso, numero) is unique (`lote_concurso_numero_unique`, concursos.ts:165), and the concurso and entidade fields are functions of their ids (inner joins). Then L does not depend on the order of the candidates.

_Proof._ Each output component is one of three kinds:

- a set function: counts, sums, min and max;
- a sequence sorted by a total order: groups (key, título, id), lotes (numero), entidade options (designação, id), the tree (catalogue order), and, **after the fix**, facts.categories and facts.places (siblings sorted by numero);
- a value taken from the search: `filters`.

`Group.concurso` and the designação of each entidade count are taken from the first row seen. Both are functions of their id, so any choice gives the same value. ∎

**Before the fix, Theorem 2 was false.** [`concursoFacts`](../../apps/web/src/shared/modules/discovery/domain/concursoFacts.ts) built `categories` and `places` in sibling order. That is the database's row order, and the query has no ORDER BY, so PostgreSQL gives no order ([PostgreSQL, SELECT › ORDER BY](https://www.postgresql.org/docs/current/sql-select.html#SQL-ORDERBY)). The summary shows both lists as "A · B" ([concursoFacts.viewModel.ts:71](../../apps/web/src/pages/discovery/viewModels/concursoFacts.viewModel.ts) and line 33). Minimal counterexample: one concurso with lote 1 (categoria 1) and lote 2 (categoria 2). Rows [1, 2] give `categories: ["1","2"]`, and rows [2, 1] give `["2","1"]`. Fix: `concursoFacts` sorts its siblings by numero, which is a canonical form.

**Theorem 3 (conservation).**

1. count = Σ |group.lotes|.
2. Σ over offered entidades of their counts equals count. "Offered" means every option when E\* = ∅, and only the options in E\* otherwise.
3. Assume **A_point**: every stored point is the catalogue point of the lote's place, and a «todo o distrito» lote has distritoCode = parent(placeId). Then, if S\* = ∅: treeTotal + |listed lotes without a place| = count.

_Proof of 3._

- With S\* = ∅, Pl is ≡ true, so the tree counts common ∧ En(E\*), which is exactly listed.
- A leaf p is in T iff `admitsPlace(p)`. Under A_point, `admitsPlace(placeId(l))` holds iff R(l): the point kinds test the same point, «todo o distrito» tests the same distrito, and «todo o país» is the root.
- Each listed lote with a place therefore falls on exactly one leaf of T, and the interior nodes sum their children. ∎

A_point is necessary as well as sufficient. Experiment E3 breaks it with one lote: count = 1 and treeTotal = 0. Choosing that lote's place then drops out of S\*, so the place filter is silently unapplied. The collector satisfies A_point today because it copies its points from the same catalogue ([lotePlace.ts:110–131](../../apps/collector/src/modules/recolha/domain/lotePlace.ts)). Nothing enforces A_point when the CAOP edition changes.

**Theorem 4 (normalisation reaches a fixed point in one step).** L(ν(s)) = L(s) and ν(ν(s)) = ν(s).

_Proof._

- min(min(d, r), r) = min(d, r).
- (X ∩ O) ∩ O = X ∩ O for the categorias and the entidades. Known does not depend on the search.
- An applied valor range stays applied, and an unapplied one becomes {}, which is also unapplied.
- T does not depend on S, because the tree counts omit Pl. So S ∩ ids(T) is idempotent. ∎

**Theorem 5 (monotonicity).** The listed set is antitone in each of three orders:

- d (a smaller distance lists a subset);
- containment of applied valor ranges;
- inclusion of non-empty estado sets.

Each filter is monotone in its parameter, and ∧ preserves monotonicity. The theorem stops at deliberate discontinuities, where an empty or invalid choice means "no filter": estado ∅, an inverted valor range ([discoverySearch.ts:47](../../apps/web/src/shared/modules/discovery/domain/discoverySearch.ts)), and categorias, entidades or places that drop out of ν. The `filters` echo makes each of these visible, so the page can show it.

## 3. Algebra, canonical forms and expressiveness

- **Algebra.** The filters form a commutative, idempotent monoid under ∧, with "admits all" as its identity. So the order of `commonFilters` does not matter, and moving cheap filters first is a confluent, terminating rewrite (permutations of a commutative idempotent product). The cross-counts follow a leave-one-out pattern over two dimensions: one pass computes common, then one pass each for the place counts and the entidade counts, so the total stays O(n).
- **Facts.** count, the sums (with null absorbing), min, max and the category set are commutative monoid homomorphisms over sibling multisets. Ordered lists are not, which is why they need the numero canonical form.
- **Canonical forms.** `normaliseEstados` and `normaliseCategorias` map a set to one representative. `normaliseEntidadeIds` and `normalisePlaceIds` keep the chosen order. Two URLs that differ only in that order give the same listing except for the order of the `filters` echo, so the search quotient by observational equivalence is not fully canonical. This is by design ("in the order chosen").
- **Expressiveness.** A search is a conjunction of one disjunction per dimension. It cannot express a disjunction across dimensions, such as "categoria 1 in Leiria or categoria 2 anywhere". It cannot negate (except through the tree's complement expansion in `togglePlace`), and it measures distance only from the company. These limits belong to the `DiscoverySearch` abstraction, not to the implementation.

## 4. Complexity and bounds

- **Time.** T(n) = O(n·(F + h) + C + g log g + u log u + k·|T|) in expectation, with F = 7 filters and h ≤ 3 place levels. Space is O(n + C).
- **Lower bounds.** Ω(n), by an adversary argument: any unread candidate could change count. Ω(g log g) in the comparison model, since distinct publication dates reduce sorting to the group order (Knuth, TAOCP 3, §5.3.1). The implementation meets both up to constants.
- **E1 (measured).** Node 24, in-memory adapter, seeded world, radius 100 km, no estado filter, median of 7 runs:

  | candidates | listed | median ms | haversines |
  | ---------- | ------ | --------- | ---------- |
  | 0          | 0      | 2.2       | 5 346      |
  | 10 000     | 7 813  | 105       | 29 351     |
  | 40 000     | 31 126 | 446       | 100 761    |

  The log–log slope over 5k–40k is 1.05, so the growth is linear. The kept 10 000-lote bound of 1 s ([listLotes.useCase.test.ts](../../apps/web/src/shared/modules/discovery/useCases/listLotes/listLotes.useCase.test.ts)) holds with a 10× margin on this host.

- **E2 (information bound).** Haversines run at 2.39 per candidate above the tree's fixed 5 346. The minimum is one per lote with a point, about 0.71 per candidate in the generator. The extra evaluations come from `RadiusFilter.admits`, `DistanceFilter`, and `listedLoteOf` running twice (once for the group, once for facts). 100k haversines cost 10–17 ms, so the redundancy is about 2–4 % of the run time. Removing it would save little and would add caching that has to be proved correct, so the recommendation is to leave it.
- **Impossibility.** With the current `Narrowing` interface, the Worker must read every candidate row. An output-sensitive bound of Ω(m + siblings) would need a per-company index of radius membership, invalidated whenever the radius, the company or the collected data change. That does not pay at one company per installation ([ADR 0002](../adr/0002-one-company-now-scoped-by-company.md)).

## 5. Other properties

- **Hyperproperties.** Observational determinism is Theorem 2. It is checked by self-composition: H2 runs a permuted copy, and H7 compares PostgreSQL with in-memory. Noninterference between companies (ADR 0002) means company A's listing does not depend on the manual categorias of other companies. H7 checks it with a decoy company that has a different categoria on every lote. The left join on the primary key (company_id, lote_id) cannot duplicate rows.
- **Representation independence.** The largest class of repository behaviours that preserves the contract: return a **duplicate-free** superset of the narrowed lotes that is closed under siblings, in any order. Duplicates would double the counts. Drizzle stays inside this class: lote.id is the primary key, and the joins are many-to-one or go through a primary key.
- **Termination.** Every loop runs over a finite array. The recursion in `placeTreeOf` and `pathTo` follows the catalogue's levels, whose ranking function is todoPais/distrito > concelho > freguesia, and the catalogue builds parents before children. `datesBetween` is capped at 366 days.
- **Fixed points.** The tree counts are a bottom-up sum over a finite tree: one pass reaches the least fixed point, and no widening is needed. No computation iterates over an infinite lattice.
- **Incrementality.** count and facts are homomorphisms, so the deltas from new lotes could be maintained (Budiu et al. 2023, DBSP). Estado depends on now: it is piecewise constant, with breakpoints at the deadlines. Recomputing costs about 0.1 s per 10k lotes and needs no invalidation, so recomputation is the right choice at this scale.
- **Scheduling and concurrency.** These don't apply: one request runs one sequential pass. The only shared state is `DrizzleLoteRepository`'s cache, and it lives for one request (`createServices` builds a repository per request). Its key includes `deadlineNotBefore` in milliseconds, so it only serves repeated reads within that request. The access races are handled in [#451](https://github.com/prumod/prumod/pull/451).
- **Runtime assumption.** The título tie-break and `lisbonDate` depend on the runtime's ICU data. They are verified on Node 24 only, not on the Workers runtime.

## 6. Verification strategy and results

The helper tests follow the [keep-only-scenario-tests decision](../decisions/2026-11-10-keep-only-scenario-tests.md): they stay only through a recorded risk decision. Generator: [randomListing.ts](../../apps/web/tests/support/randomListing.ts). It produces worlds that satisfy the collector's invariants, with edge deadlines (now ± 1 ms, now − 1 day ± 1 ms), Lisbon midnight in winter and summer, inverted ranges, and unknown ids.

| ID    | Claim                                              | Test                                                                                                                                      | Result                                                                                                  |
| ----- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| H1    | Theorem 1, on an in-memory model of the SQL        | [listLotes.laws.test.ts](../../apps/web/src/shared/modules/discovery/useCases/listLotes/listLotes.laws.test.ts)                           | 450 cases pass                                                                                          |
| H2    | Theorem 2                                          | same                                                                                                                                      | **failed** before the fix (facts order); passes after                                                   |
| H3    | Theorem 3 (with A_point)                           | same                                                                                                                                      | passes                                                                                                  |
| H4    | sort order, numero order, estado                   | same                                                                                                                                      | passes                                                                                                  |
| H5    | Theorem 4                                          | same                                                                                                                                      | passes                                                                                                  |
| H6    | Theorem 5                                          | same                                                                                                                                      | passes                                                                                                  |
| H7    | Theorem 1 on real PostgreSQL, plus noninterference | [listLotes.refinement.server.test.ts](../../apps/web/src/shared/modules/discovery/useCases/listLotes/listLotes.refinement.server.test.ts) | 6 worlds × 20 searches; **failed** before the fix (every diff in facts.categories/places); passes after |
| E1–E3 | scaling, haversine count, A_point counterexample   | [discoveryListingExperiment.ts](../../apps/web/tests/typical/discoveryListingExperiment.ts)                                               | figures above                                                                                           |

**Reproducing the results.**

- H1–H6: `npx vitest run apps/web/src/shared/modules/discovery/useCases/listLotes/listLotes.laws.test.ts`. `LISTING_CASES=1000` widens the search, and `LISTING_SEED=<n>` reruns one world.
- H7: `node scripts/with-test-postgres.mjs npx vitest run apps/web/src/shared/modules/discovery/useCases/listLotes/listLotes.refinement.server.test.ts`.
- E1–E3: from `apps/web`, run `npx tsx tests/typical/discoveryListingExperiment.ts`.

The kept bounding-box property test ([boundingBox.test.ts](../../apps/web/src/shared/modules/discovery/domain/boundingBox.test.ts)) covers the box margin of Theorem 1(a). The generator does not stress that margin.

## 7. Derived implementation

The minimal implementation that refines the contract is the existing `ListLotesUseCase` with one change: `concursoFacts` sorts its siblings by numero. The refinement argument is the abstraction function from row sequences to sets, together with Theorems 1–4.

Left unchanged on purpose:

- the one-day slack in the narrowing (sound, no measured cost);
- the redundant haversines (2–4 % of the run time).

## 8. Gaps

- The theorems are not mechanised. A machine proof of Theorem 1(a) would need a model of floating-point haversine, which costs far more than the property test it would replace.
- A_point is assumed. I did not check whether adopting a new CAOP edition recomputes the stored lote points.
- Nothing ran on the Workers runtime, so the ICU-dependent collation and dates there are unverified.
- The DB round-trip time was not measured. The E1 times are in-memory only.
- H7 covers 150 concursos per company and 120 listings. It does not test PostgreSQL's plan-dependent row orders beyond what those runs happened to produce.

## References

- Abadi, M., Lamport, L. "The existence of refinement mappings." _Theoretical Computer Science_ 82(2), 1991.
- Hoare, C. A. R. "Proof of correctness of data representations." _Acta Informatica_ 1, 1972.
- Reynolds, J. C. "Types, abstraction and parametric polymorphism." IFIP 1983 (representation independence).
- Clarkson, M., Schneider, F. "Hyperproperties." _Journal of Computer Security_ 18(6), 2010.
- Barthe, G., D'Argenio, P., Rezk, T. "Secure information flow by self-composition." CSFW 2004.
- Clarke, E., Grumberg, O., Jha, S., Lu, Y., Veith, H. "Counterexample-guided abstraction refinement." CAV 2000.
- Cobleigh, J., Giannakopoulou, D., Păsăreanu, C. "Learning assumptions for compositional verification." TACAS 2003.
- Claessen, K., Hughes, J. "QuickCheck." ICFP 2000.
- McKeeman, W. "Differential testing for software." _Digital Technical Journal_ 10(1), 1998.
- Budiu, M. et al. "DBSP: automatic incremental view maintenance for rich query languages." VLDB 2023.
- Cousot, P., Cousot, R. "Abstract interpretation." POPL 1977.
- Matuschek, J. "Finding points within a distance of a latitude/longitude using bounding coordinates." 2010.
- Knuth, D. _The Art of Computer Programming_, vol. 3, §5.3.1.
