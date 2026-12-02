# Alerta Concursos Públicos — interfaces reais

> Os identificadores de funcionalidades neste documento são anteriores à transcrição 3. Consultar a [correspondência de identificadores](../../../README.md#correspondência-de-identificadores).

Capturas de 08-10-2026, obtidas por interação no browser, sem conta, subscrição ou pagamento. São interfaces públicas reais, não páginas de marketing.

| Captura                                                      | Interface e origem                                                                                                                             | Relação com Now                                                                                   | Limites                                                                                                                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [01-public-search.jpg](01-public-search.jpg)                 | `https://my.alertaconcursospublicos.pt/`: formulário com descrição, CPV, tipo de contrato, distrito/concelho, publicação, prazo e preço mínimo | Controlos relacionados com N02                                                                    | A presença dos filtros não demonstra utilização gratuita. Não existe mapa/raio visível.                                                              |
| [02-search-requires-login.jpg](02-search-requires-login.jpg) | Após selecionar Empreitadas de obras públicas e clicar Pesquisar, a aplicação redirecionou para login                                          | Barreira de acesso N02                                                                            | Não se criou conta. Não foi confirmada utilização dos filtros sem subscrição.                                                                        |
| [03-public-list.jpg](03-public-list.jpg)                     | Lista pública com 10 registos por página: anúncio, descrição, entidade, preço, publicação e data-limite                                        | Lista N03 e componentes de N04                                                                    | Lista geral, não resultado filtrado para obras. A mudança de 50 para 10 registos foi possível sem login. Sem mapa.                                   |
| [04-quarteira-detail.jpg](04-quarteira-detail.jpg)           | `https://my.alertaconcursospublicos.pt/concursos/143541`: detalhe e texto extraído do anúncio 24851/2026, empreitada na Av. de Ceuta           | N04 parcial: entidade, objeto, preço, prazo, localização, duração e ligações de origem/plataforma | Texto do anúncio carregado na página; PDF original e peças do concurso não foram descarregados nem validados. Não comprova organização de peças N08. |
| [05-quarteira-overview.jpg](05-quarteira-overview.jpg)       | Parte superior do mesmo detalhe, à escala do browser                                                                                           | N04 parcial                                                                                       | Vista limitada à parte superior; ver 04 para o conteúdo completo.                                                                                    |
| [06-calendar-options.jpg](06-calendar-options.jpg)           | Menu Adicionar ao Calendário, com Apple, Google, iCal, Microsoft 365, Teams e Outlook.com                                                      | Apoio ao acompanhamento de prazos, relacionado com N05                                            | Apenas menu aberto. Nenhum evento foi criado/exportado. Não demonstra linha temporal, avisos de proximidade ou calendário interno N05.               |

O detalhe mostra preço de 157.067,61 €, publicação 08-10-2026 e data-limite 28-10-2026. O texto extraído do anúncio inclui prazo de execução de 180 dias e prazo de propostas 28-10-2026 às 23:59; são prazos distintos. Estes são valores apresentados pela ferramenta, não uma validação jurídica ou confirmação independente no DRE.

## Vistas legíveis adicionais — 08-10-2026

| Captura                                                                      | Conteúdo                                                                | Utilidade potencial para o Derlan                                                       |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [07-announcement-links.jpg](07-announcement-links.jpg)                       | Ligações ao DRE e à plataforma, início do texto extraído                | Conferir a origem da informação.                                                        |
| [08-location-execution-submission.jpg](08-location-execution-submission.jpg) | Quarteira/Loulé, execução de 180 dias e entrega até 28-10-2026 às 23:59 | Avaliar deslocações e disponibilidade; distinguir duração da obra do prazo da proposta. |
| [09-documents-guarantee.jpg](09-documents-guarantee.jpg)                     | Texto com ligação às peças e caução de 5%                               | Localizar documentos e encargos a rever antes de preparar a proposta.                   |

Capturadas sem login nem pagamento e acrescentadas à página 03 do [mesmo canvas](../../Prumod%20Feature%20References.tldraw). As peças externas não foram descarregadas nem validadas; não comprova organização documental N08 ou verificação jurídica.

## Acesso indisponível: CYPE

Foi aberto o pedido oficial de avaliação em `https://info.cype.com/pt/licenca-de-avaliacao/#Solicitud_licencia_evaluacion`. A página anuncia 30 dias gratuitos, todos os programas/módulos e nenhum pagamento inicial. O formulário pede nome, apelido, telefone, e-mail, morada, distrito, localidade, país e código postal; não apresenta empresa/NIF. Nenhum dado foi preenchido ou enviado.

Não há ainda licença ou aplicação CYPE acessível nesta sessão. As capturas de tabelas de preços e cronograma financeiro N10/L09 dependem de o utilizador completar o pedido com os seus dados, obter aprovação e instalar a aplicação. A página comercial e o formulário não são capturas das funcionalidades e não foram incluídos como tal.

## Verificação

As capturas foram abertas e inspecionadas visualmente. Pesquisa submetida: bloqueada por login. Lista e detalhe: acessíveis sem login. Menu de calendário: acessível, sem envio para serviços externos. Não se alteraram contas nem se submeteram propostas.
