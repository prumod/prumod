import { describe, expect, it } from "vitest";
import { defaultSearch } from "./discoverySearch.js";
import { DiscoveryView } from "./DiscoveryView.value.js";

const consulta = "5d3c1b0e-8a4f-4c2e-9b7d-1f6a2e3c4d5e";
const outra = "6e4d2c1f-9b50-4d3f-8c8e-2a7b3f4d5e6f";

const initial = DiscoveryView.initial();

describe("DiscoveryView.historyStepsTo", () => {
  it("takes no step when only the selection differs, so no navigation is made", () => {
    const next = DiscoveryView.withLoteSelection(initial, [consulta], "replace");

    // result verification
    expect(DiscoveryView.historyStepsTo(next, initial)).toEqual([]);
  });

  it("replaces the entry when only the filters or the sort change", () => {
    const next = DiscoveryView.withSort(initial, "deadline");

    // result verification
    expect(DiscoveryView.historyStepsTo(next, initial)).toEqual([
      { search: next.search, replace: true },
    ]);
  });

  it("pushes an entry when only the consulta changes", () => {
    const next = DiscoveryView.openConcurso(initial, consulta);

    // result verification
    expect(DiscoveryView.historyStepsTo(next, initial)).toEqual([
      { search: next.search, replace: false },
    ]);
  });

  it("replaces with the filters and then pushes the consulta, so Back closes only the consulta", () => {
    const next = DiscoveryView.openConcurso(DiscoveryView.withSort(initial, "deadline"), consulta);

    // result verification
    expect(DiscoveryView.historyStepsTo(next, initial)).toEqual([
      { search: DiscoveryView.withSort(initial, "deadline").search, replace: true },
      { search: next.search, replace: false },
    ]);
  });

  it("keeps the consulta that was open while the filters change, and pushes the other one", () => {
    const before = DiscoveryView.openConcurso(initial, consulta);
    const next = DiscoveryView.openConcurso(DiscoveryView.withSort(before, "deadline"), outra);

    // result verification
    expect(DiscoveryView.historyStepsTo(next, before)).toEqual([
      { search: DiscoveryView.withSort(before, "deadline").search, replace: true },
      { search: next.search, replace: false },
    ]);
  });

  it("replaces the entry once when only the sort changes while a comparison is open, as the comparison stays open", () => {
    const compared = DiscoveryView.withComparison(initial, [consulta, outra]);
    const next = DiscoveryView.withSort(compared, "deadline");

    // result verification
    expect(next.search.comparisonLoteIds).toEqual([consulta, outra]);
    expect(DiscoveryView.historyStepsTo(next, compared)).toEqual([
      { search: next.search, replace: true },
    ]);
  });

  it("closes an open comparison with the filters that change, before it pushes a new screen", () => {
    const compared = DiscoveryView.withComparison(initial, [consulta, outra]);
    const next = DiscoveryView.openConcurso(DiscoveryView.withSort(initial, "deadline"), consulta);

    // result verification
    expect(DiscoveryView.historyStepsTo(next, compared)[0]).toEqual({
      search: { ...defaultSearch, sort: "deadline" },
      replace: true,
    });
  });
});

describe("DiscoveryView.afterBack", () => {
  it("shows the screen of the entry that Back reached with the filters and the sort the person has now (PRD story 23)", () => {
    const entry = DiscoveryView.openConcurso(initial, consulta);
    const current = DiscoveryView.withSort(initial, "deadline");

    // result verification
    expect(DiscoveryView.afterBack(entry, current).search).toEqual({
      ...defaultSearch,
      sort: "deadline",
      consultaId: consulta,
    });
  });

  it("closes the consulta that was open when the entry Back reached has none, and keeps the filters", () => {
    const current = DiscoveryView.withSort(
      DiscoveryView.openConcurso(initial, consulta),
      "deadline",
    );

    // result verification
    expect(DiscoveryView.afterBack(initial, current).search).toEqual({
      ...defaultSearch,
      sort: "deadline",
    });
  });

  it("closes the comparison and keeps the sort that changed while it was open", () => {
    const compared = DiscoveryView.withComparison(initial, [consulta, outra]);
    const current = DiscoveryView.withSort(compared, "deadline");

    // result verification
    expect(DiscoveryView.afterBack(initial, current).search).toEqual({
      ...defaultSearch,
      sort: "deadline",
    });
  });
});
