# Lot identifier vs lot description in DR procedure announcements

**Research date:** 2026-12-19
**Scope:** Diário da República, 2.ª série, Parte L «Anúncio de procedimento» and «Anúncio de concurso urgente» published 2024-03-05 to 2026-12-14. For each lot, does the structured «Identificador do Lote» (`LOT-000k`) disagree with a lot number named in that lot's description?

## Finding

Among 20,639 procedure announcements that carry structured lot identifiers, **171 (0.83%, 95% CI 0.71–0.96%)** have at least one lot whose description names a different lot number. Counted per lot it is **1,468 of 180,402 lots (0.81%)**. The rate is stable by year (0.89%, 0.74%, 0.88%). It is concentrated, not rare noise: the 171 notices come from 96 entities.

| Definition (notice has ≥ 1 such lot)                                           | Notices | of 20,639 | 95% CI (Wilson) |
| ------------------------------------------------------------------------------ | ------- | --------- | --------------- |
| **Core:** description _starts_ with a different `Lote N` (classes B+C)         | 141     | 0.68%     | 0.58–0.81%      |
| **Headline:** core + embedded different number + extra number (B+C+D+E)        | 171     | 0.83%     | 0.71–0.96%      |
| **Upper bound:** headline + plot-of-land «lote» numbers (B+C+D+E+F)            | 193     | 0.94%     | 0.81–1.08%      |
| Headline, but denominator = 11,654 notices where any lot text names a `Lote N` | 171     | 1.47%     | 1.26–1.70%      |

The Wilson intervals assume independent notices. Entities repeat (see [Clustering](#clustering)), so they are optimistic.

**This is not an exact national percentage.** It is a census of the notices in one official open-data corpus (see [Limits](#limits)), and the mismatch test is a text heuristic whose false positives I inspected by hand.

## Definitions

- **Unit:** one `Anúncio de procedimento` or `Anúncio de concurso urgente` (`nAnuncio` as in the IMPIC file). Alterações, retificações and prorrogações are not in the numerator or denominator.
- **Denominator (D):** notices whose PDF contains at least one structured lot id `LOT-\d+` (`Nº: LOT-0001` in section 6, «Lotes»). D = **20,639** notices, **180,402** lots (one lot = one distinct `LOT-000k` in one notice).
- **Numerator:** a lot whose `Descrição do Lote` names a lot number `N` (pattern `lote N`, `Lote n.º N`, `Lote - N`, `sublote N`) that differs from `k` of its own `LOT-000k`. Classes, applied in this order by [`lotclass.py`](lot-id-vs-description/lotclass.py):

| Class                   | Meaning                                                                          | Lots    | Notices |
| ----------------------- | -------------------------------------------------------------------------------- | ------- | ------- |
| `NO_REF`                | description names no `Lote <number>` (includes `Lote A`, empty text)             | 77,597  | 9,245   |
| `CONSISTENT`            | every `Lote <number>` named has base `k` (`Lote 2A` on `LOT-0002` is consistent) | 101,248 | 11,567  |
| `B_LABEL_DIFFERS`       | starts with plain `Lote N`, `N ≠ k`                                              | 992     | 133     |
| `C_SUBLABEL_DIFFERS`    | starts with `Lote N<suffix>`, `Lote N (Grupo g)` or `Sublote`, base `N ≠ k`      | 140     | 20      |
| `D_EMBEDDED_DIFFERS`    | names `Lote N ≠ k` but does not start with a lot label                           | 294     | 25      |
| `E_LABEL_OK_PLUS_OTHER` | starts with `Lote k` and also names another `Lote N`                             | 42      | 9       |
| `F_CADASTRAL`           | the other number is a plot of land or dwelling (street, loteamento, alvará, …)   | 89      | 26      |

Notice counts per class overlap (a notice can hold lots of several classes); the distinct counts in the first table are what matter. Source: [`pdf_summary.txt`](lot-id-vs-description/pdf_summary.txt).

## Corpus

No official API exposes the notices as structured fields. `diariodarepublica.pt` returned an empty page to a plain fetch, and a web search found no JSON/XML feed from the INCM. What exists is the IMPIC dataset on dados.gov.pt, which indexes every announcement and links its DR PDF.

- Dataset: [Contratos Públicos - Portal Base - IMPIC - Anúncios de 2012 a 2026](https://dados.gov.pt/datasets/contratos-publicos-portal-base-impic-anuncios-de-2012-a-2026), licence `other-pd`, last updated 2026-12-16T23:28Z.
- API call that lists the files: `curl https://dados.gov.pt/api/1/datasets/contratos-publicos-portal-base-impic-anuncios-de-2012-a-2026/`. Resources are yearly `anuncios<YYYY>.json` and `.xlsx`.
- Used files (SHA-256 of the copies I scanned):
  - [anuncios2024.json](https://dados.gov.pt/s/resources/contratos-publicos-portal-base-impic-anuncios-de-2012-a-2026/20261216-232743-f52cb377/anuncios2024.json) `a78aeeaa54223f5a7e35180c729d3ece8a55d8774333f23051bb6160336481ea`, 28,196 records
  - [anuncios2025.json](https://dados.gov.pt/s/resources/contratos-publicos-portal-base-impic-anuncios-de-2012-a-2026/20261216-232732-4c51df95/anuncios2025.json) `d5fcf0adf0ac7c33aac8002febbccffaefbe02a1e6be166b68333edfc93ffdef`, 33,488 records
  - [anuncios2026.json](https://dados.gov.pt/s/resources/contratos-publicos-portal-base-impic-anuncios-de-2012-a-2026/20261216-232717-f497c8d4/anuncios2026.json) `8daae113c862bef0a9617fc6fde604e5a183abb281cb14c1bdf0c552b1605c38`, 28,889 records
- Each record has `nAnuncio`, `IdIncm`, `dataPublicacao`, `tipoActo`, `url` (the DR PDF, e.g. [29542/2026](https://files.diariodarepublica.pt/cp_hora/2026/12/244/419980041.pdf)) and `Lotes[]` (`numLot`, `designacaoLote`, …).
- The structured lot identifier is specified by [Portaria n.º 318-A/2023, Anexo I, p. 6 («Pág. 44-(7)»), row 4.1 «Identificador do lote (Se Lotes=Sim)», type «Numérico»](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=6). The `LOT-0001` form appears in the PDFs from 2024-03-05 (earliest PDF in the scan); 1,043 earlier notices in the JSON have lots but no `LOT-` id and are outside D.

### Why the JSON alone is not enough

I first scanned the JSON (script [`lotscan.py`](lot-id-vs-description/lotscan.py), output [`json_shortcut_summary.txt`](lot-id-vs-description/json_shortcut_summary.txt)). It misleads for three reasons, each measured against the PDFs:

1. `numLot` is written `LOT-0001` for only 1,856 notices. For 17,940 more it is a plain digit (`"1"`), so a `LOT-` filter sees 9% of D.
2. For 1,949 notices in D the JSON has no lots at all (`Lotes` null).
3. For 54 notices in D the JSON lot numbers differ from the PDF's (example: IdIncm 417442462 has PDF lots 8–12, JSON 1–5). The JSON's `numLot` is therefore not always the official identifier.

JSON-only results: `LOT-` only, 19 of 1,856 notices (1.02%); `LOT-` or digits, 201 of 19,796 (1.02%), 1,713 of 176,575 lots (0.97%). These bracket the PDF result but overstate it, so the PDF scan is primary.

## Method

Scripts are in [`lot-id-vs-description/`](lot-id-vs-description/) and run with `python3 -I`. Run the commands below with the scripts' directory as the working directory for `candlist.py`/`fetch.sh`, and keep the data in the fixed layout the scripts expect: `/tmp/lotscan_data` (JSON), `/tmp/lotscan_pdf/all` (PDF text), `/tmp/lotscan_pdf/zero.list` (sample list), `/tmp/lotscan_out` (results).

```sh
# 1. data: three JSON files (URLs above) into /tmp/lotscan_data
# 2. which PDFs: every non-"0 lots" procedure notice, plus a seeded sample of the rest
python3 -I candlist.py cand            /tmp/lotscan_data/anuncios202{4,5,6}.json > cand.list   # 27,920 distinct IdIncm
python3 -I candlist.py zero:400:20261219 /tmp/lotscan_data/anuncios202{4,5,6}.json > zero.list  # 400 of 51,434
# 3. download each DR PDF and keep only pdftotext -layout output (needs curl, poppler)
cat cand.list zero.list | xargs -P 5 -L 1 sh -c './fetch.sh /tmp/lotscan_pdf/all $0 $1'
# 4. scan
python3 -I pdfscan.py /tmp/lotscan_pdf/all /tmp/lotscan_out zero.list /tmp/lotscan_data/anuncios202{4,5,6}.json
python3 -I final.py      # CIs and alternative denominator
```

- **Universe:** the three files hold 90,065 DR-numbered records (508 more are `JORAA-…` or other non-DR ids and are excluded). 78,588 distinct `nAnuncio` are procedure announcements or urgent ones.
- **Why 400 sampled PDFs:** 51,434 of those 78,588 have a JSON lot list of just `"0"`. I fetched a seeded random 400 of them (seed 20261219, [`zero_sample.list`](lot-id-vs-description/zero_sample.list)); none contained a `LOT-` id or «Procedimento com lotes? Sim». I take their D contribution as 0, with a 95% upper bound of about 0.75% of 51,434, i.e. at most about 386 missed notices (rule of three). Adding all 386 to D would lower the headline rate to 0.81%.
- **Coverage:** 28,309 PDFs parsed (27,909 candidate + 400 sample). 11 candidate PDFs failed `pdftotext` and are missing; 32 further first-try failures were retried and succeeded.
- **Parser check:** for every parsed PDF, the number of distinct `LOT-\d+` strings equals the number of lots parsed from section 6 (0 mismatches over 27,909 candidate notices; `pdf_parse_mismatch.tsv` came out empty and is not committed). Twelve random class-B hits were compared with the raw PDF lines and matched exactly (for example [10685/2025](https://files.diariodarepublica.pt/cp_hora/2025/04/079/418968147.pdf) `LOT-0026` = «Lote 27»).

## Results by year

| Year of publication | Notices in D | Flagged (B–E) | Rate  |
| ------------------- | ------------ | ------------- | ----- |
| 2024 (from 03-05)   | 5,633        | 50            | 0.89% |
| 2025                | 7,951        | 59            | 0.74% |
| 2026 (to 12-14)     | 7,055        | 62            | 0.88% |

Full hit list, one row per flagged lot with notice id, date and PDF URL: [`pdf_hits.tsv`](lot-id-vs-description/pdf_hits.tsv) (1,557 rows).

## False positives and false negatives

**Classes B and C (133 + 20 notices) are real mismatches by construction.** I read the first and last flagged lot of every notice. The pattern is mostly administrative, not a parse artefact:

- Of 117 notices with only class B, 59 have a constant offset between id and label (a labelling that starts at `Lote 3`, or `Lote 46` on `LOT-0045`), 11 repeat the same label on several ids (e.g. [2872/2026](https://files.diariodarepublica.pt/cp_hora/2026/02/026/419950043.pdf): «Lote 1 - MICROCATETER CO-AXIAL 2.7FR 130CM» on `LOT-0002`, `LOT-0003` and `LOT-0004`), and 47 are neither.
- Ids and labels also diverge when lots are listed out of order ([22778/2024](https://files.diariodarepublica.pt/cp_hora/2024/10/209/418265877.pdf): `LOT-0017` = «Lote 9 - Póvoa de Varzim», `LOT-0009` = «Lote 10 - Santa Maria da Feira»).
- Class C is notation, not necessarily a different lot: `Lote 1B` on `LOT-0002`, `Lote 1.2`, `Lote 1 (Grupo 2)`. [28324/2026](https://files.diariodarepublica.pt/cp_hora/2026/11/232/419978716.pdf) mixes `Lote 1.B`… and `Lote 2.A`… on consecutive ids. Whether the number «differs» is a judgement; the core row in the table counts it, a stricter reader would drop its 20 notices (B only: 133 notices, 0.64%).

**Class D (25 notices) is about half false positive.** Real internal numbering: [18474/2024](https://files.diariodarepublica.pt/cp_hora/2024/09/171/418087603.pdf) «ANDRÉ SOARES - LOTE 5» on `LOT-0004` (47 lots), [28359/2026](https://files.diariodarepublica.pt/cp_hora/2026/11/232/419978665.pdf) «…2026/2027 - LOTE 2 - 15 PORTÁTEIS» on `LOT-0001`, and «Sub Lote 1.2» families ([977/2025](https://files.diariodarepublica.pt/cp_hora/2025/01/011/418561753.pdf)). False or doubtful: street addresses not caught by the plot filter («Praceta Natália Correia, Lote 2 - RC Dto.», 11270/2026), «Lotes 1 a 12» describing the whole procedure (19323/2024), and cross-references to another procurement lot («contratadas no Lote 1», 24133/2024).

**Class E (9 notices) are true «description names another lote»** but are cross-references, not relabelling: «Lote 2 - … ao do Lote 1» (12661/2024), «Teste adicional ao lote 1 - posição 110» ([20481/2025](https://files.diariodarepublica.pt/cp_hora/2025/07/145/419359441.pdf)), «LOTE 14 - EXCLUSÕES LOTE 2» ([9554/2026](https://files.diariodarepublica.pt/cp_hora/2026/04/073/419957647.pdf)). The Leiria case in [GLOSSARY.md](../../GLOSSARY.md) is this class: `LOT-0001` = «Lote 1- Lote 5 (Maceira, Parceiros e Azoia)» in [29542/2026](https://files.diariodarepublica.pt/cp_hora/2026/12/244/419980041.pdf) (the procedure is titled «LOTE 5 E LOTE 6»; the two lots are `LOT-0001` and `LOT-0002`).

**Cutoff note for the supplied Leiria PDF.** The corpus snapshot ends on 2026-12-14, while [29542/2026](https://files.diariodarepublica.pt/cp_hora/2026/12/244/419980041.pdf) was published later. It is therefore not included in the 171-notice count. It is one additional confirmed example of the Class E pattern, so the exact Leiria-like examples observed are **at least 10**. I did not scan every notice published after the cutoff, so I do not fold it into a new percentage.

**Class F (26 notices) is a false positive for «procurement lot»** but is an explicit different `lote` number, so it is the upper bound only: «Bairro Cruz da Picada, Avenida do Escurinho, Lote 38 - 4º Dto» ([11270/2026](https://files.diariodarepublica.pt/cp_hora/2026/04/084/419959756.pdf)), «Lote 6 - Construção de 6 fogos … (Lote 8 do alvará do loteamento 3/2004)» ([29162/2026](https://files.diariodarepublica.pt/cp_hora/2026/12/240/419979397.pdf)).

**False negatives (not in the headline).** Among the roughly 77,600 lots with no numeric `Lote N`, I searched for other forms ([`fneg.py`](lot-id-vs-description/fneg.py), [`sens.py`](lot-id-vs-description/sens.py)):

| Form not matched                      | Lots     | Differing from `k`                         |
| ------------------------------------- | -------- | ------------------------------------------ |
| Description is only a number          | 7,393    | 61 lots, 10 notices (mostly product codes) |
| Roman numeral (`Lote II`)             | 665      | 2 notices                                  |
| `Lot 3` (English)                     | 18       | 0                                          |
| Letter label (`Lote A`)               | 458 + 84 | not numeric, excluded                      |
| Other ids (`Prédios nº 264`, `n.º 6`) | 991      | not lot numbers                            |
| Empty description                     | 238      | none                                       |

Adding the roman and bare-number cases would add at most 12 notices to 171 (0.83% → at most 0.89%).

## Clustering

The 171 flagged notices come from 96 entities. Largest: Unidade Local de Saúde de Almada-Seixal (16), Município de Arcos de Valdevez (10), Município de Leiria (7), then several entities with 5 each. Several are repeated rounds of the same tender with the same labelling (Arcos de Valdevez «Lote 2 - Zona de Rio Cabrão…» recurs in 13439/2024, 15631/2026, 21487/2026). The rate per entity or per tender family would be lower than 0.83%.

## Limits

1. **Not the full national population.** The corpus is what entities registered with Portal BASE through platforms; IMPIC says so itself and the BASE site warns it can lag the DR. I did not establish that it lists every DR Parte L announcement. A cross-check against the empreitada count in [proposal-deadline.md](proposal-deadline.md) (473 anúncios, 8 May–25 Aug 2026) did not reconcile: the IMPIC file has 1,766 procedure notices tagged «Empreitadas de obras públicas» in that window, so the two use different filters and I cannot say which is complete.
2. **Only structured-ID notices from 2024-03-05.** Older notices have no `LOT-` id, and the 2012–2023 files were not scanned.
3. **Alterações are not scanned.** The JSON shows 338 alteração notices with `LOT-` ids; their text was not fetched.
4. **Text heuristic.** `pdftotext -layout` flattens the PDF; a lot description is read from `Descrição do Lote:` up to the next field. Class boundaries (B vs C, D vs F) are judgement calls, shown in the tables so a different cut can be applied from `pdf_hits.tsv`.
5. **Denominator choice moves the rate** between 0.83% (all notices with a lot id) and 1.47% (only notices whose lots are labelled «Lote N»).
6. **The 0-lots stratum is sampled** (400 of 51,434), bounding but not eliminating missed notices.

## Files

- [`lot-id-vs-description/lotclass.py`](lot-id-vs-description/lotclass.py), [`pdflots.py`](lot-id-vs-description/pdflots.py), [`pdfscan.py`](lot-id-vs-description/pdfscan.py): classifier, PDF-text lot parser, main scan.
- [`candlist.py`](lot-id-vs-description/candlist.py), [`fetch.sh`](lot-id-vs-description/fetch.sh): choose and download the PDFs.
- [`lotscan.py`](lot-id-vs-description/lotscan.py): JSON-only shortcut.
- [`crosscheck.py`](lot-id-vs-description/crosscheck.py), [`fneg.py`](lot-id-vs-description/fneg.py), [`sens.py`](lot-id-vs-description/sens.py), [`final.py`](lot-id-vs-description/final.py): JSON-vs-PDF check, false-negative scans, CIs. `final.py` has the headline counts typed in; update them if a script output changes.
- [`pdf_hits.tsv`](lot-id-vs-description/pdf_hits.tsv), [`pdf_summary.txt`](lot-id-vs-description/pdf_summary.txt), [`json_shortcut_summary.txt`](lot-id-vs-description/json_shortcut_summary.txt), [`zero_sample.list`](lot-id-vs-description/zero_sample.list): results and the sample list.
- The downloaded JSON and PDF text are not committed.
