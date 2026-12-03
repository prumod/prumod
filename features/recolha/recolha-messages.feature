# language: pt
Funcionalidade: Mensagens da recolha na descoberta
  Como [utilizador](../../ROLES.md#utilizador)
  Quero saber, numa data de publicação, se a recolha correu, falhou ou ainda não correu
  Para não confundir uma falha com um dia sem concursos, nem uma tabela vazia com um dia sem anúncios

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: A listagem devolve o estado da recolha de cada data do intervalo
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a recolha de 01/12/2026 correu com concursos
    E que a recolha de 02/12/2026 falhou
    Quando a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 01/12/2026 |
      | publicação até | 03/12/2026 |
    Então a listagem dá o estado de cada data:
      | data       | estado               |
      | 01/12/2026 | correu com concursos |
      | 02/12/2026 | falhou               |
      | 03/12/2026 | ainda não correu     |

  @backend
  Esquema do Cenário: Um dia mostra a mensagem da sua recolha
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a recolha de 02/12/2026 <estado>
    Quando a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 02/12/2026 |
      | publicação até | 02/12/2026 |
    Então a descoberta mostra a mensagem «<mensagem>»
    E a descoberta não mostra «Não há concursos para mostrar»

    Exemplos:
      | estado               | mensagem                                                                         |
      | correu sem concursos | Não houve concursos publicados em 02/12/2026.                                    |
      | falhou               | A recolha de 02/12/2026 falhou; os concursos desse dia podem estar incompletos. |
      | ainda não correu     | A recolha de 02/12/2026 ainda não correu.                                        |

  Cenário: Um dia passado sem nenhuma recolha fica «falhou»
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Dado que nenhuma recolha de 01/12/2026 correu
    Quando a Ana abre a descoberta
    E a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 01/12/2026 |
      | publicação até | 01/12/2026 |
    Então a descoberta mostra a mensagem «A recolha de 01/12/2026 falhou; os concursos desse dia podem estar incompletos.»

  Cenário: Um dia com a recolha correta e lotes dentro do raio mostra a tabela, sem mensagem de recolha
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Dado que a recolha de 02/12/2026 correu com concursos
    E que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    Quando a Ana abre a descoberta
    E a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 02/12/2026 |
      | publicação até | 02/12/2026 |
    Então a tabela lista os lotes:
      | concurso                                    | lote | distância |
      | Requalificação da Escola Básica de Marrazes | 1    | 4 km      |
    E a descoberta não mostra nenhuma mensagem de recolha

  Cenário: Um dia que correu com concursos, mas cujos lotes estão fora do raio, mostra «Não há concursos para mostrar»
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Dado que a recolha de 02/12/2026 correu com concursos
    E que o Prumod tem o lote 1 do concurso «Obra distante» a 62 km da empresa
    Quando a Ana abre a descoberta
    E a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 02/12/2026 |
      | publicação até | 02/12/2026 |
    Então a descoberta mostra a mensagem «Não há concursos para mostrar»
    E a descoberta não mostra «Não houve concursos publicados em 02/12/2026.»

  Cenário: Um dia que correu com concursos, mas cujos lotes o filtro de estado esconde, mostra «Não há concursos para mostrar»
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Dado que a recolha de 02/12/2026 correu com concursos
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  | prazo de entrega |
      | Escola Básica de Marrazes | 01/12/2026 17:00 |
    Quando a Ana abre a descoberta
    E a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 02/12/2026 |
      | publicação até | 02/12/2026 |
    Então a descoberta mostra a mensagem «Não há concursos para mostrar»
    E a tabela não lista o concurso «Escola Básica de Marrazes»

  Cenário: Uma recolha falhada mostra a mensagem junto com os concursos já recolhidos
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Dado que a recolha de 02/12/2026 falhou
    E que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    Quando a Ana abre a descoberta
    E a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 02/12/2026 |
      | publicação até | 02/12/2026 |
    Então a descoberta mostra a mensagem «A recolha de 02/12/2026 falhou; os concursos desse dia podem estar incompletos.»
    E a tabela lista os lotes:
      | concurso                                    | lote | distância |
      | Requalificação da Escola Básica de Marrazes | 1    | 4 km      |

  Cenário: Um intervalo mostra um só aviso com as datas cuja recolha falhou, cada uma com a sua ligação
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Dado que a recolha de 30/11/2026 falhou
    E que a recolha de 01/12/2026 falhou
    E que a recolha de 02/12/2026 correu sem concursos
    Quando a Ana abre a descoberta
    E a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 30/11/2026 |
      | publicação até | 02/12/2026 |
    Então a descoberta mostra um só aviso: «A recolha falhou nestas datas:»
    E o aviso lista estas datas, cada uma com a sua ligação ao Diário da República:
      | data       | ligação                           |
      | 30/11/2026 | Diário da República de 30/11/2026 |
      | 01/12/2026 | Diário da República de 01/12/2026 |
    E o aviso não mostra mais nada além destas datas e ligações
    E a descoberta não mostra «Não há concursos para mostrar»

  Cenário: Um intervalo sem recolhas falhadas não mostra aviso, e a tabela vazia diz que não há concursos para mostrar
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Dado que a recolha de 01/12/2026 correu sem concursos
    E que a recolha de 02/12/2026 correu sem concursos
    Quando a Ana abre a descoberta
    E a Ana filtra os lotes por:
      | filtro         | valor      |
      | publicação de  | 01/12/2026 |
      | publicação até | 02/12/2026 |
    Então a descoberta mostra a mensagem «Não há concursos para mostrar»
    E a descoberta não mostra nenhum aviso de recolha falhada

  Cenário: Sem filtro de data de publicação, uma recolha falhada não mostra aviso
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Dado que a recolha de 01/12/2026 falhou
    Quando a Ana abre a descoberta
    Então a descoberta mostra a mensagem «Não há concursos para mostrar»
    E a descoberta não mostra nenhum aviso de recolha falhada
