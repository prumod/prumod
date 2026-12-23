# @prumod/shared

Plain TypeScript that the web browser, the web Worker and the collector all read: no JSX, no DOM, no Node or Worker APIs, no runtime dependencies. The design is [Now discovery, «Packages and apps»](../../docs/reference/technical-design-now-discovery.md#packages-and-apps).

| Module            | Public entry                | What it holds                                                                                                    |
| ----------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/places/`     | `@prumod/shared/places`     | `PlaceCatalogue`: CAOP2025 distritos, concelhos and freguesias with one point each, and the special leaves       |
| `src/categorias/` | `@prumod/shared/categorias` | Annex I categorias and subcategorias, and the fixed CPV prefix table (`categoriaOfCpv`: the longest prefix wins) |
| `src/lisbon/`     | `@prumod/shared/lisbon`     | Conversions between instants and Lisbon's calendar and clocks, and calendar-day arithmetic                       |

## Places

`PlaceCatalogue.caop2025()` reads `src/places/internal/caop2025.json`, which the import below writes. The file is checked in; the CAOP downloads are not.

- **Ids.** A distrito, concelho and freguesia use their CAOP code (2, 4 and 6 digits). A special leaf is its parent's id + `:todo` («Todo o concelho», «Todo o distrito») or `:porIdentificar` («Freguesia por identificar»); «Todo o país» is `pais:todo`.
- **Autonomous regions (risk R1).** An anúncio writes «Região Autónoma dos Açores» or «Região Autónoma da Madeira» where it writes a distrito, while CAOP codes the two regions by island (31–32, 41–49). Each region is one distrito-level node, `RAA` and `RAM`, with all its concelhos below it; no island is a node. `RAA:todo` and `RAM:todo` are their «Todo o distrito» leaves, and `distritoPoints("RAA")` lists every concelho and freguesia point of the islands.
- **Points.** One representative point per concelho and freguesia, in WGS84: the pole of inaccessibility of the largest part of its polygons (always inside the place, unlike a centroid). CAOP2025 counts the Ilhas Selvagens, 270 km from Madeira, in the freguesia Funchal (Sé), and there the largest islet outweighs the part on Madeira; so a freguesia's parts compete only within 100 km of its concelho's point (and all of them, when none is). «Todo o concelho» and «Freguesia por identificar» have their concelho's point. A distrito and «Todo o país» have none.
- **Outline.** `loadCaop2025Outline()` from `@prumod/shared/places/outline` loads `src/places/internal/caop2025.topo.json`: one TopoJSON topology of the 308 concelhos, from the same GeoPackages, with each border stored once. The import simplifies it (Visvalingam, `RETAINED_POINTS` = 0.02 as the quantile that topojson-simplify takes) and quantizes it to about 1e-4 degrees; the file is about 270 KB raw and 86 KB gzip. The distrito borders are the concelho borders between two distritos. The web app loads it as its own chunk when the places map first opens.
- **Names.** `findDistrito`, `findConcelho` and `findFreguesia` look a place up by the name an anúncio prints, ignoring case, accents and extra spaces, and the «Freguesia de» / «União das freguesias de» prefixes. A concelho is looked up inside its distrito, and a freguesia inside its concelho, because names repeat («Lagoa» is in Faro and in the Açores).

### Reproduce the import

From the repository root, with Node 24 (the version of [`checks.yml`](../../.github/workflows/checks.yml); the import runs TypeScript directly and reads the GeoPackages with `node:sqlite`):

```sh
bun run import:caop
```

It downloads three zips from `geo2.dgterritorio.gov.pt` into `packages/shared/.cache/caop2025/` (about 140 MB; git ignores it), stops if the SHA-256 of any zip differs from the one pinned in [`scripts/caop/sources.ts`](scripts/caop/sources.ts), and writes `src/places/internal/caop2025.json`. The same files always give the same bytes. When DGT publishes a new edition, change the URLs, the pins and the edition name, run the command, and review the diff: each place is one line.

### Attribution

The data is © Direção-Geral do Território (DGT), Carta Administrativa Oficial de Portugal (CAOP) 2025, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The licence asks to credit DGT, link the licence and say what changed. `PlaceCatalogue.attribution` carries the credit line (`© DGT, CAOP2025 (CC BY 4.0)`), the licence, the source and the statement of changes, so each screen that shows the data or what derives from it can print them.

## Categorias

- Annex I is the list of Lei n.º 41/2015 as Lei n.º 25/2018 replaced it: 5 categorias and 59 subcategorias, from [Which categorias and subcategorias does annex I list?](https://github.com/prumod/prumod/issues/159).
- The CPV table is the 70 rows that [#170](https://github.com/prumod/prumod/issues/170) approved, provisional. `categoriaOfCpv` takes the longest matching prefix of the main CPV and ignores the check digit; a CPV that no prefix matches, or a row marked «Por classificar», gives `porClassificar`. The collector hashes `cpvPrefixTable` to know when to recompute.
