# Diário da República fixtures

Real public anúncios of the Diário da República, 2.ª série, Parte L, as `unpdf` extracts their
text (`extractText(pdf, { mergePages: true })`). Each file is named by the anúncio's IdIncm, the
last part of its PDF link, `https://files.diariodarepublica.pt/cp_hora/<year>/<month>/<issue>/<IdIncm>.pdf`.
No PDF is committed.

The names and posts of the anúncios' authors (section 28) are replaced with
«[retirado da fixture]»: Prumod never keeps section 28. The free-form CP anúncios have no section 28; their signature lines are replaced the same way.

| File            | Anúncio    | What it shows                                                             |
| --------------- | ---------- | ------------------------------------------------------------------------- |
| `419978880.txt` | 28442/2026 | Empreitada without lotes; a «União das Freguesias» in section 9           |
| `419979006.txt` | 28525/2026 | Empreitada with «Distrito: Todos»                                         |
| `419978993.txt` | 28532/2026 | Empreitada in Lisboa; a freguesia written «Freguesia de X - Lisboa»       |
| `419978900.txt` | 28450/2026 | Empreitada with three places in section 9; a designação on two lines      |
| `419964514.txt` | 15608/2026 | Original of 17369/2026: an empreitada with two lotes                      |
| `419966402.txt` | 17369/2026 | Alteração of an empreitada with two lotes                                 |
| `419974319.txt` | 24618/2026 | Original of 26672/2026: an empreitada without lotes                       |
| `419976827.txt` | 26672/2026 | Alteração of an empreitada                                                |
| `419978781.txt` | 28535/2026 | Aquisição de Serviços                                                     |
| `419978871.txt` | 28448/2026 | Alteração of an Aquisição de Serviços                                     |
| `419979421.txt` | 28946/2026 | Hasta pública de alienação de bens móveis (a sale; no contract type)      |
| `419979520.txt` | 28983/2026 | Another hasta pública, with a free-text object                            |
| `320069361.txt` | 28965/2026 | Free-form CP anúncio (no numbered template): a service, relative deadline |
| `320069634.txt` | 28964/2026 | Free-form CP anúncio: supplies, a price per lote, relative deadline       |
| `320069736.txt` | 28969/2026 | Free-form CP anúncio: an empreitada, a price and a printed deadline       |
| `320069776.txt` | 28968/2026 | Free-form CP anúncio: supplies                                            |
| `320070079.txt` | 28992/2026 | Free-form CP anúncio: software, price written «€ 431 650,00»              |

| `feed-2026-12-02.xml` | — | The Parte L feed of 2026-12-02, cut to its first three items |
