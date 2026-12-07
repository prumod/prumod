# Diário da República fixtures

Real public anúncios of the Diário da República, 2.ª série, Parte L, as `unpdf` extracts their
text (`extractText(pdf, { mergePages: true })`). Each file is named by the anúncio's IdIncm, the
last part of its PDF link, `https://files.diariodarepublica.pt/cp_hora/<year>/<month>/<issue>/<IdIncm>.pdf`.
No PDF is committed.

The names and posts of the anúncios' authors (section 28) are replaced with
«[retirado da fixture]»: Prumod never keeps section 28.

| File            | Anúncio    | What it shows                                                        |
| --------------- | ---------- | -------------------------------------------------------------------- |
| `419978880.txt` | 28442/2026 | Empreitada without lotes; a «União das Freguesias» in section 9      |
| `419979006.txt` | 28525/2026 | Empreitada with «Distrito: Todos»                                    |
| `419978993.txt` | 28532/2026 | Empreitada in Lisboa; a freguesia written «Freguesia de X - Lisboa»  |
| `419978900.txt` | 28450/2026 | Empreitada with three places in section 9; a designação on two lines |
| `419964514.txt` | 15608/2026 | Original of 17369/2026: an empreitada with two lotes                 |
| `419966402.txt` | 17369/2026 | Alteração of an empreitada with two lotes                            |
| `419974319.txt` | 24618/2026 | Original of 26672/2026: an empreitada without lotes                  |
| `419976827.txt` | 26672/2026 | Alteração of an empreitada                                           |
| `419978781.txt` | 28535/2026 | Aquisição de Serviços                                                |
| `419978871.txt` | 28448/2026 | Alteração of an Aquisição de Serviços                                |

| `feed-2026-12-02.xml` | — | The Parte L feed of 2026-12-02, cut to its first three items |
