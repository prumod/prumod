# language: pt
Funcionalidade: Filtrar e ordenar os lotes
  Como [utilizador](../../ROLES.md#utilizador)
  Quero filtrar a tabela por distância, data de publicação, prazo de entrega e estado, e ordená-la pela data de publicação ou pelo prazo de entrega
  Para ver só o que interessa hoje, sem perder a escolha ao recarregar a página

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Por omissão só entram os concursos abertos, e os concursos sem prazo indicado também
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | prazo de entrega | intenção de cancelamento |
      | Requalificação do Moinho    | 14/12/2026 17:00 | não                      |
      | Escola Básica de Marrazes   | 01/12/2026 17:00 | não                      |
      | Pavilhão Desportivo         | 14/12/2026 17:00 | sim                      |
      | Mercado Municipal de Pombal | não indicado     | não                      |
    Quando a Ana abre a descoberta
    Então a tabela lista os concursos por esta ordem:
      | concurso                    |
      | Mercado Municipal de Pombal |
      | Requalificação do Moinho    |
    Mas a tabela não lista o concurso «Escola Básica de Marrazes»
    E a tabela não lista o concurso «Pavilhão Desportivo»

  @backend
  Esquema do Cenário: Marcar outros estados acrescenta os concursos desses estados
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | prazo de entrega | intenção de cancelamento |
      | Requalificação do Moinho    | 14/12/2026 17:00 | não                      |
      | Escola Básica de Marrazes   | 01/12/2026 17:00 | não                      |
      | Pavilhão Desportivo         | 14/12/2026 17:00 | sim                      |
      | Mercado Municipal de Pombal | não indicado     | não                      |
    Quando a Ana filtra os lotes por:
      | filtro | valor     |
      | estado | <estados> |
    Então a tabela lista os concursos «<concursos>»

    Exemplos:
      | estados                                           | concursos                                                                                             |
      | Prazo terminado                                   | Escola Básica de Marrazes, Mercado Municipal de Pombal                                                |
      | Intenção de cancelamento                          | Pavilhão Desportivo, Mercado Municipal de Pombal                                                      |
      | Aberto, Prazo terminado, Intenção de cancelamento | Escola Básica de Marrazes, Mercado Municipal de Pombal, Pavilhão Desportivo, Requalificação do Moinho |
      | nenhum                                            | Escola Básica de Marrazes, Mercado Municipal de Pombal, Pavilhão Desportivo, Requalificação do Moinho |

  @backend
  Cenário: Filtrar por distância lista só os lotes até essa distância
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
      | Centro de Saúde de Soure                    | 1    | Coimbra  | Soure    | Todas                                     |
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 30 km |
    Então a tabela lista os lotes:
      | concurso                                    | lote | distância |
      | Mercado Municipal de Pombal                 | 1    | 23 km     |
      | Requalificação da Escola Básica de Marrazes | 1    | 4 km      |

  @backend
  Cenário: Um lote a 30,4 km passa o filtro até 30 km, porque a lista o mostra como «30 km»
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» a 30,4 km da empresa
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 30 km |
    Então a tabela lista o lote 1 do concurso «Obra de teste» com a distância «30 km»

  @backend
  Cenário: Um lote a 30,5 km não passa o filtro até 30 km, porque a lista o mostra como «31 km»
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» a 30,5 km da empresa
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 30 km |
    Então a tabela não lista nenhum lote

  @backend
  Cenário: Pedir uma distância maior do que o raio continua a pesquisar só até ao raio
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» a 30 km da empresa
    E que o Prumod tem o lote 1 do concurso «Obra distante» a 62 km da empresa
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 80 km |
    Então a tabela lista o lote 1 do concurso «Obra de teste» com a distância «30 km»
    E o filtro de distância aplicado é de 50 km

  @backend
  Cenário: Se o raio da empresa descer abaixo do filtro, o filtro desce com ele
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» a 23 km da empresa
    E que o Prumod tem o lote 1 do concurso «Obra distante» a 30 km da empresa
    E que o raio de pesquisa da empresa desce para 25 km
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 40 km |
    Então a tabela lista o lote 1 do concurso «Obra de teste» com a distância «23 km»
    E o filtro de distância aplicado é de 25 km

  @backend
  Esquema do Cenário: O filtro de distância não esconde um lote só por lhe faltar a localização
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» sem distância, no local «<local>»
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 10 km |
    Então a tabela lista o lote 1 do concurso «Obra de teste» sem distância

    Exemplos:
      | local                    |
      | Vários locais            |
      | Localização desconhecida |
      | Todo o distrito          |
      | Todo o país              |

  @backend
  Esquema do Cenário: Filtrar por data de publicação inclui as duas datas, e cada uma é opcional
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | data de publicação |
      | Requalificação do Moinho    | 24/11/2026         |
      | Escola Básica de Marrazes   | 25/11/2026         |
      | Pavilhão Desportivo         | 01/12/2026         |
      | Mercado Municipal de Pombal | 02/12/2026         |
    Quando a Ana filtra os lotes por:
      | filtro         | valor |
      | publicação de  | <de>  |
      | publicação até | <até> |
    Então a tabela lista os concursos «<concursos>»

    Exemplos:
      | de         | até        | concursos                                                                   |
      | 25/11/2026 | 01/12/2026 | Escola Básica de Marrazes, Pavilhão Desportivo                              |
      | 25/11/2026 | sem limite | Escola Básica de Marrazes, Pavilhão Desportivo, Mercado Municipal de Pombal |
      | sem limite | 25/11/2026 | Requalificação do Moinho, Escola Básica de Marrazes                         |

  @backend
  Esquema do Cenário: Filtrar por prazo de entrega inclui o dia das duas datas, e não esconde o concurso sem prazo indicado
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | prazo de entrega |
      | Requalificação do Moinho    | 04/12/2026 12:00 |
      | Pavilhão Desportivo         | 05/12/2026 17:00 |
      | Escola Básica de Marrazes   | 10/12/2026 17:00 |
      | Mercado Municipal de Pombal | não indicado     |
    Quando a Ana filtra os lotes por:
      | filtro               | valor |
      | prazo de entrega de  | <de>  |
      | prazo de entrega até | <até> |
    Então a tabela lista os concursos «<concursos>»

    Exemplos:
      | de         | até        | concursos                                                                   |
      | sem limite | 05/12/2026 | Requalificação do Moinho, Pavilhão Desportivo, Mercado Municipal de Pombal  |
      | 05/12/2026 | sem limite | Pavilhão Desportivo, Escola Básica de Marrazes, Mercado Municipal de Pombal |
      | 05/12/2026 | 09/12/2026 | Pavilhão Desportivo, Mercado Municipal de Pombal                            |

  @backend
  Cenário: Os filtros combinam-se: o que foi publicado hoje até 30 km
    Dado que o Prumod tem os concursos:
      | concurso                    | data de publicação | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | 02/12/2026         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | 02/12/2026         | Leiria   | Pombal   | Todas                                     |
      | Centro de Saúde de Soure    | 02/12/2026         | Coimbra  | Soure    | Todas                                     |
      | Pavilhão Desportivo         | 25/11/2026         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    Quando a Ana filtra os lotes por:
      | filtro         | valor      |
      | distância      | 30 km      |
      | publicação de  | 02/12/2026 |
      | publicação até | 02/12/2026 |
    Então a tabela lista os concursos:
      | concurso                    |
      | Escola Básica de Marrazes   |
      | Mercado Municipal de Pombal |

  @backend
  Cenário: Ordenar por prazo de entrega põe o prazo mais próximo primeiro e os prazos não indicados no fim
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | prazo de entrega |
      | Requalificação do Moinho    | 10/12/2026 17:00 |
      | Pavilhão Desportivo         | 04/12/2026 12:00 |
      | Escola Básica de Marrazes   | 04/12/2026 12:00 |
      | Mercado Municipal de Pombal | não indicado     |
    Quando a Ana ordena a descoberta por prazo de entrega
    Então a tabela lista os concursos por esta ordem:
      | concurso                    |
      | Escola Básica de Marrazes   |
      | Pavilhão Desportivo         |
      | Requalificação do Moinho    |
      | Mercado Municipal de Pombal |

  @backend
  Cenário: Limpar os filtros repõe os valores por omissão e mantém a ordem
    Dado que a Ana ordenou a descoberta por prazo de entrega
    E que a Ana filtrou os lotes por:
      | filtro               | valor           |
      | distância            | 30 km           |
      | publicação de        | 25/11/2026      |
      | publicação até       | 01/12/2026      |
      | prazo de entrega de  | 05/12/2026      |
      | prazo de entrega até | 09/12/2026      |
      | estado               | Prazo terminado |
    Quando a Ana limpa os filtros
    Então a descoberta fica sem distância, sem datas e só com o estado «Aberto»
    E a descoberta continua ordenada por prazo de entrega

  Cenário: A descoberta abre com os filtros por omissão
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta
    Então a Ana vê o filtro de distância em 50 km, entre 1 km e 50 km
    E a Ana vê as datas de publicação e de prazo de entrega por preencher
    E a Ana vê só o estado «Aberto» marcado
    E a Ana vê a descoberta ordenada por data de publicação

  Cenário: A Ana filtra com os controlos o que foi publicado hoje até 20 km
    Dado que o Prumod tem os concursos:
      | concurso                    | data de publicação | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | 02/12/2026         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | 02/12/2026         | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Desportivo         | 25/11/2026         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana filtra os lotes por:
      | filtro         | valor      |
      | distância      | 20 km      |
      | publicação de  | 02/12/2026 |
      | publicação até | 02/12/2026 |
    Então a Ana vê o concurso «Escola Básica de Marrazes» com o lote 1
    E a Ana vê a contagem «1 lote»
    Mas a Ana não vê o concurso «Mercado Municipal de Pombal»
    E a Ana não vê o concurso «Pavilhão Desportivo»

  Cenário: Sem lotes que passem os filtros, a Ana vê que não há concursos para mostrar
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 10 km |
    Então a Ana vê «Não há concursos para mostrar»
    E a Ana vê a contagem «0 lotes»

  Cenário: Os filtros e a ordem ficam no endereço e mantêm-se ao recarregar a página
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro    | valor |
      | distância | 20 km |
    E a Ana ordenou a descoberta por prazo de entrega
    Quando a Ana recarrega a página
    Então a Ana vê o filtro de distância em 20 km
    E a Ana vê a descoberta ordenada por prazo de entrega
    E a Ana vê o concurso «Escola Básica de Marrazes» com o lote 1
    Mas a Ana não vê o concurso «Mercado Municipal de Pombal»

  Cenário: Um endereço com um valor inválido usa a omissão desse valor e mantém os outros
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta por um endereço com a distância «abc» e a ordem por prazo de entrega
    Então a Ana vê o filtro de distância em 50 km, entre 1 km e 50 km
    E a Ana vê a descoberta ordenada por prazo de entrega

  Cenário: Mudar os filtros ou a ordem não acrescenta passos ao histórico
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a política de privacidade
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro    | valor |
      | distância | 20 km |
    E a Ana ordenou a descoberta por prazo de entrega
    Quando a Ana volta atrás no navegador
    Então a Ana está na política de privacidade

  Cenário: Limpar filtros repõe tudo, mantém a ordem e deixa no endereço só a ordem
    Dado que o Prumod tem os concursos:
      | concurso                    | data de publicação | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal | 25/11/2026         | Leiria   | Pombal   | Todas     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana ordenou a descoberta por prazo de entrega
    E a Ana filtrou os lotes por:
      | filtro        | valor           |
      | distância     | 20 km           |
      | publicação de | 02/12/2026      |
      | estado        | Prazo terminado |
    Quando a Ana limpa os filtros
    Então a Ana vê o filtro de distância em 50 km, entre 1 km e 50 km
    E a Ana vê as datas de publicação e de prazo de entrega por preencher
    E a Ana vê só o estado «Aberto» marcado
    E a Ana vê a descoberta ordenada por prazo de entrega
    E a Ana vê o concurso «Mercado Municipal de Pombal» com o lote 1
    E o endereço da descoberta só indica a ordem por prazo de entrega

  @backend
  Esquema do Cenário: Um valor mau no endereço cai para o padrão e não afeta a ordem
    Quando a Ana abre a descoberta por um endereço com <campo> «<valor>» e a ordem por prazo de entrega
    Então a descoberta usa o valor por omissão de <campo>
    E a descoberta continua ordenada por prazo de entrega

    Exemplos:
      | campo                | valor                                  |
      | a distância          | abc                                    |
      | a distância          | 0                                      |
      | a distância          | 1.5                                    |
      | a distância          | [30]                                   |
      | a data de publicação | garbage                                |
      | a data de publicação | {"from":"garbage"}                     |
      | a data de publicação | {"from":"2026-13-45"}                  |
      | a data de publicação | {"to":"2026-02-31"}                    |
      | a data de publicação | {"from":5}                             |
      | a data de publicação | {"__proto__":{"from":"2026-01-01"}}    |
      | o prazo de entrega   | {"from":"garbage"}                     |
      | o prazo de entrega   | {"from":"2026-13-45"}                  |
      | o prazo de entrega   | {"to":"2026-02-31"}                    |
      | o prazo de entrega   | [1,2]                                  |
      | o estado             | abc                                    |
      | o estado             | ["fechado"]                            |

  Cenário: Duas mudanças seguidas, sem esperar entre elas, ficam ambas
    Dado que o Prumod tem os concursos:
      | concurso                    | data de publicação | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | 02/12/2026         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | 02/12/2026         | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Desportivo         | 25/11/2026         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana filtra de seguida, sem esperar entre uma e outra, os lotes por:
      | filtro        | valor      |
      | distância     | 20 km      |
      | publicação de | 02/12/2026 |
    Então a Ana vê o filtro de distância em 20 km
    E a Ana vê o concurso «Escola Básica de Marrazes» com o lote 1
    Mas a Ana não vê o concurso «Mercado Municipal de Pombal»
    E a Ana não vê o concurso «Pavilhão Desportivo»
