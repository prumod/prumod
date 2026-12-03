# language: pt
@backend
Funcionalidade: Só entram anúncios de empreitadas
  Como [utilizador](../../ROLES.md#utilizador)
  Quero que só entrem anúncios de empreitadas
  Para não ler outros contratos, como refeições escolares ou transportes

  @system
  Cenário: A recolha guarda os concursos de empreitadas e deixa de fora os outros contratos
    Dado que o Diário da República publicou em 02/12/2026 os anúncios:
      | anúncio    | tipo de contrato             | designação do contrato                                          |
      | 28442/2026 | Empreitada de Obras Públicas | Empreitada: Reabilitação e Ampliação da Escola Básica de Madail |
      | 28443/2026 | Aquisição de Bens Móveis     | Aquisição de uma central de monitorização cardiorrespiratória   |
      | 28450/2026 | Aquisição de Serviços        | Fornecimento de refeições escolares                             |
    Quando a recolha de 02/12/2026 corre
    Então o Prumod tem o concurso «Empreitada: Reabilitação e Ampliação da Escola Básica de Madail»
    Mas o Prumod não tem os anúncios 28443/2026 e 28450/2026

  Cenário: Um concurso recolhido guarda os dados do anúncio e a ligação, sem o PDF
    Dado que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 28442/2026:
      | entidade adjudicante    | Município de Oliveira de Azeméis                                                                                               |
      | designação do contrato  | Empreitada: Reabilitação e Ampliação da Escola Básica de Madail                                                                |
      | prazo para apresentação | 14/12/2026 17:00                                                                                                               |
      | local de execução       | Aveiro, Oliveira de Azemeis, União das Freguesias de Oliveira de Azeméis, Santiago de Riba-Ul, Ul, Macinhata da Seixa e Madail |
      | vocabulário principal   | 45214210                                                                                                                       |
      | preço base s/IVA        | 220.000,00 EUR                                                                                                                 |
      | prazo de execução       | 180 dias                                                                                                                       |
    Quando a recolha de 02/12/2026 corre
    Então o Prumod tem o concurso «Empreitada: Reabilitação e Ampliação da Escola Básica de Madail»:
      | entidade adjudicante | Município de Oliveira de Azeméis |
      | data de publicação   | 02/12/2026                       |
      | prazo de entrega     | 14/12/2026 17:00                 |
    E o concurso tem um só lote, o lote 1:
      | folha de local    | União das freguesias de Oliveira de Azeméis, Santiago de Riba-Ul, Ul, Macinhata da Seixa e Madail |
      | CPV               | 45214210                                                                                          |
      | categoria do CPV  | Edifícios e património construído                                                                 |
      | valor anunciado   | 220 000,00 €                                                                                      |
      | prazo de execução | 180 dias                                                                                          |
    E o concurso tem o anúncio 28442/2026, com a sua ligação ao Diário da República
    Mas o Prumod não guarda o PDF do anúncio

  Cenário: Repetir a recolha não duplica um concurso
    Dado que a recolha de 02/12/2026 já guardou o concurso do anúncio de empreitada 28442/2026
    E o Diário da República continua a publicar o anúncio 28442/2026 em 02/12/2026
    Quando a recolha de 02/12/2026 corre outra vez
    Então o Prumod tem um só concurso com o anúncio 28442/2026
    E esse concurso tem um só lote

  Cenário: Um anúncio de outro contrato não se volta a ler
    Dado que a recolha de 02/12/2026 já leu o anúncio 28443/2026, de aquisição de bens móveis
    E o Diário da República continua a publicar o anúncio 28443/2026 em 02/12/2026
    Quando a recolha de 02/12/2026 corre outra vez
    Então a recolha não lê outra vez o anúncio 28443/2026
    E o Prumod não tem o anúncio 28443/2026

  Esquema do Cenário: Um anúncio que a recolha ainda não junta fica por ler, com a sua ligação
    Dado que o Diário da República publicou em 02/12/2026 o anúncio 28460/2026, que <caso>
    Quando a recolha de 02/12/2026 corre
    Então a recolha de 02/12/2026 tem o anúncio 28460/2026 por ler, com a sua ligação ao Diário da República
    E o Prumod não tem nenhum concurso com o anúncio 28460/2026

    Exemplos:
      | caso                                                          |
      | é de empreitada e altera o anúncio 27310/2026                 |
      | é de empreitada e tem um lote em vários locais                |
      | é de empreitada e tem um lote num concelho que a CAOP não tem |
      | é de empreitada e não tem nenhum lote                         |

  Esquema do Cenário: Um anúncio que a recolha não consegue ler ou guardar fica por ler, e a recolha guarda os outros, falha e avisa
    Dado que o Diário da República publicou em 02/12/2026 os anúncios de empreitada 28442/2026 e 28460/2026
    E <problema>
    Quando a recolha de 02/12/2026 corre
    Então a recolha de 02/12/2026 tem o anúncio 28442/2026 por ler, com a sua ligação ao Diário da República
    E o Prumod tem o concurso do anúncio 28460/2026
    E a recolha de 02/12/2026 fica «falhou»
    E é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio

    Exemplos:
      | problema                                                |
      | o anúncio 28442/2026 não se consegue ler                |
      | a base de dados recusa os dados do anúncio 28442/2026   |

  Cenário: A recolha de uma data continua «falhou» enquanto tiver um anúncio que não conseguiu ler
    Dado que a recolha de 02/12/2026 falhou porque não conseguiu ler o anúncio de empreitada 28442/2026
    Quando a recolha de 02/12/2026 corre outra vez
    Então a recolha não lê outra vez o anúncio 28442/2026
    E a recolha de 02/12/2026 fica «falhou»
    E é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio

  Esquema do Cenário: A recolha de uma data fica com o estado da sua última execução
    Dado que o Diário da República publicou em 02/12/2026 <anúncios>
    Quando a recolha de 02/12/2026 corre
    Então a recolha de 02/12/2026 fica «<estado>»

    Exemplos:
      | anúncios                                      | estado               |
      | o anúncio de empreitada 28442/2026            | correu com concursos |
      | só os anúncios de outros contratos 28443/2026 | correu sem concursos |
      | nenhum anúncio                                | correu sem concursos |

  Cenário: Uma recolha que não chega ao Diário da República falha, guarda os concursos já recolhidos e avisa sem conteúdo
    Dado que a recolha de 02/12/2026 já guardou o concurso do anúncio de empreitada 28442/2026
    E o Diário da República não responde
    Quando a recolha de 02/12/2026 corre outra vez
    Então a recolha de 02/12/2026 fica «falhou»
    E o Prumod continua a ter o concurso do anúncio 28442/2026
    E é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio

  Cenário: Uma recolha que falha a meio fica «falhou», mesmo depois de uma execução que correu
    Dado que a recolha de 02/12/2026 já correu sem concursos
    E o Diário da República publicou depois em 02/12/2026 o anúncio de empreitada 28442/2026
    E a recolha perde a ligação à base de dados ao guardar o anúncio 28442/2026
    Quando a recolha de 02/12/2026 corre outra vez
    Então a recolha de 02/12/2026 fica «falhou»
    E é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio

  Cenário: Uma recolha que falha ao ler a lista do Diário da República fica «falhou», mesmo depois de uma execução que correu
    Dado que a recolha de 02/12/2026 já correu sem concursos
    E a recolha falha por um erro inesperado ao ler a lista de anúncios do Diário da República
    Quando a recolha de 02/12/2026 corre outra vez
    Então a recolha de 02/12/2026 fica «falhou»
    E é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio

  Cenário: Um anúncio que o Diário da República não entrega por agora fica para a recolha seguinte, e a recolha guarda os outros
    Dado que o Diário da República publicou em 02/12/2026 os anúncios de empreitada 28442/2026 e 28460/2026
    E o Diário da República não entrega por agora o PDF do anúncio 28442/2026
    Quando a recolha de 02/12/2026 corre
    Então a recolha de 02/12/2026 fica «falhou»
    E o Prumod tem o concurso do anúncio 28460/2026
    Mas a recolha de 02/12/2026 não tem o anúncio 28442/2026 por ler
    E é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio

  Cenário: A recolha seguinte lê outra vez o anúncio que o Diário da República não entregou
    Dado que a recolha de 02/12/2026 falhou porque o Diário da República não entregou o PDF do anúncio de empreitada 28442/2026
    E o Diário da República volta a entregar o PDF do anúncio 28442/2026
    Quando a recolha de 02/12/2026 corre outra vez
    Então o Prumod tem o concurso do anúncio 28442/2026
    E a recolha de 02/12/2026 fica «correu com concursos»

  Cenário: Uma recolha mais recente do que a base de dados não grava nada
    Dado que a base de dados ainda não tem uma migração que a recolha já conhece
    E o Diário da República publicou em 02/12/2026 o anúncio de empreitada 28442/2026
    Quando a recolha de 02/12/2026 corre
    Então o Prumod não tem o anúncio 28442/2026
    E a recolha de 02/12/2026 continua «ainda não correu»
    E é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio
