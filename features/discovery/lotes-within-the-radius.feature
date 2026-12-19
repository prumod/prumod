# language: pt
Funcionalidade: Lotes dentro do raio da empresa
  Como [utilizador](../../ROLES.md#utilizador)
  Quero ver numa só tabela os lotes dentro do raio de pesquisa da empresa, agrupados por concurso
  Para ver de uma vez o que existe perto e saber que perfil da empresa a pesquisa usa

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: A tabela lista os lotes dentro do raio, cada um com a sua distância
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
      | Centro de Saúde de Soure                    | 1    | Coimbra  | Soure    | Todas                                     |
    Quando a Ana abre a descoberta
    Então a tabela lista os lotes:
      | concurso                                    | lote | distância |
      | Requalificação da Escola Básica de Marrazes | 1    | 4 km      |
      | Mercado Municipal de Pombal                 | 1    | 23 km     |
      | Centro de Saúde de Soure                    | 1    | 39 km     |

  @backend
  Cenário: Um lote fora do raio não aparece, nem um de todo o distrito de um distrito fora do raio
    Dado que o Prumod tem os lotes:
      | concurso                        | lote | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal     | 1    | Leiria   | Pombal   | Todas     |
      | Biblioteca Municipal de Coimbra | 1    | Coimbra  | Coimbra  | Todas     |
      | Pavilhão Municipal de Faro      | 1    | Faro     | Todos    | Todas     |
    Quando a Ana abre a descoberta
    Então a tabela lista os lotes:
      | concurso                    | lote | distância |
      | Mercado Municipal de Pombal | 1    | 23 km     |

  @backend
  Esquema do Cenário: Um lote cuja distância arredondada não passa do raio aparece com essa distância
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» a <distância> da empresa
    Quando a Ana abre a descoberta
    Então a tabela lista os lotes:
      | concurso      | lote | distância            |
      | Obra de teste | 1    | <distância mostrada> |

    Exemplos:
      | distância | distância mostrada |
      | 30,4 km   | 30 km              |
      | 50,4 km   | 50 km              |

  @backend
  Esquema do Cenário: Um lote cuja distância arredondada passa do raio não aparece
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» a <distância> da empresa
    Quando a Ana abre a descoberta
    Então a tabela não lista nenhum lote

    Exemplos:
      | distância |
      | 50,5 km   |
      | 62 km     |

  @backend
  Cenário: Um lote numa freguesia que a CAOP não tem mostra a distância ao concelho, aproximada
    Dado que o Prumod tem os lotes:
      | concurso      | lote | distrito | concelho | freguesia                                  |
      | Obra de teste | 1    | Leiria   | Pombal   | União das freguesias de Inventada do Norte |
    Quando a Ana abre a descoberta
    Então a tabela lista os lotes:
      | concurso      | lote | distância |
      | Obra de teste | 1    | ≈ 23 km   |

  @backend
  Cenário: Um lote de todo o distrito aparece, sem distância, quando algum ponto do distrito está dentro do raio
    Dado que o Prumod tem os lotes:
      | concurso                           | lote | distrito | concelho | freguesia |
      | Reabilitação de caminhos agrícolas | 1    | Coimbra  | Todos    | Todas     |
    Quando a Ana abre a descoberta
    Então a tabela lista o lote 1 do concurso «Reabilitação de caminhos agrícolas» em «Todo o distrito», sem distância e sem ⚠

  @backend
  Cenário: Um lote de todo o país aparece sempre, sem distância
    Dado que o Prumod tem os lotes:
      | concurso                          | lote | distrito | concelho | freguesia |
      | Manutenção de edifícios do Estado | 1    | Todos    | Todos    | Todas     |
    Quando a Ana abre a descoberta
    Então a tabela lista o lote 1 do concurso «Manutenção de edifícios do Estado» em «Todo o país», sem distância e sem ⚠

  @backend
  Esquema do Cenário: Um lote sem localização conhecida aparece, qualquer que seja o raio, marcado com ⚠ e o motivo
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» com o local «<local>»
    Quando a Ana abre a descoberta
    Então a tabela lista o lote 1 do concurso «Obra de teste» sem distância e com ⚠ «<local>»

    Exemplos:
      | local                    |
      | Vários locais            |
      | Localização desconhecida |

  @backend
  Cenário: Um lote sem preço base mostra «—», marcado com ⚠ e o motivo
    Dado que o Prumod tem os lotes:
      | concurso      | lote | distrito | concelho | freguesia                                 | valor anunciado |
      | Obra de teste | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa | não indicado    |
    Quando a Ana abre a descoberta
    Então a linha do lote 1 do concurso «Obra de teste» mostra o valor «—», com ⚠ «Valor não indicado no anúncio»

  @backend
  Cenário: Um lote de um concurso cujo anúncio alterou os lotes aparece marcado com ⚠ e o motivo
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa
    E que um anúncio do concurso «Obra de teste» alterou o número de lotes
    Quando a Ana abre a descoberta
    Então a linha do lote 1 do concurso «Obra de teste» mostra o ⚠ «Lotes alterados no anúncio»

  @backend
  Cenário: Cada lote mostra a obra, a categoria, o valor anunciado e o local
    Dado que o Prumod tem o lote:
      | concurso         | Requalificação da Escola Básica de Marrazes |
      | lote             | 1                                           |
      | obra             | Requalificação da Escola Básica de Marrazes |
      | categoria do CPV | Edifícios e património construído           |
      | valor anunciado  | 412 000 €                                   |
      | distrito         | Leiria                                      |
      | concelho         | Leiria                                      |
      | freguesia        | União das freguesias de Marrazes e Barosa   |
    Quando a Ana abre a descoberta
    Então a linha do lote 1 do concurso «Requalificação da Escola Básica de Marrazes» mostra:
      | obra            | Requalificação da Escola Básica de Marrazes |
      | categoria       | Edifícios e património construído           |
      | valor anunciado | 412 000 €                                   |
      | distrito        | Leiria                                      |
      | concelho        | Leiria                                      |
      | freguesia       | União das freguesias de Marrazes e Barosa   |

  @backend
  Cenário: Um lote sem categoria mostra «Por classificar»
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa
    E que o lote 1 do concurso «Obra de teste» não tem categoria
    Quando a Ana abre a descoberta
    Então a linha do lote 1 do concurso «Obra de teste» mostra a categoria «Por classificar»

  @backend
  Cenário: Os lotes de um concurso aparecem juntos, sob o concurso, pela ordem do número do lote
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação do Moinho    | 2    | Leiria   | Pombal   | Todas                                     |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas                                     |
      | Requalificação do Moinho    | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    Quando a Ana abre a descoberta
    Então o concurso «Requalificação do Moinho» aparece com os lotes 1 e 2, por esta ordem
    E o concurso «Mercado Municipal de Pombal» aparece com o lote 1

  @backend
  Cenário: Os concursos aparecem pela data de publicação, o mais recente primeiro
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | data de publicação |
      | Requalificação do Moinho    | 25/11/2026         |
      | Mercado Municipal de Pombal | 01/12/2026         |
      | Pavilhão Desportivo         | 25/11/2026         |
    Quando a Ana abre a descoberta
    Então a tabela lista os concursos por esta ordem:
      | concurso                    |
      | Mercado Municipal de Pombal |
      | Pavilhão Desportivo         |
      | Requalificação do Moinho    |

  @backend
  Esquema do Cenário: O concurso mostra o estado, que o prazo de entrega e a intenção de cancelamento decidem
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa
    E que o concurso «Obra de teste» tem o prazo de entrega <prazo de entrega> e <intenção>
    Quando a Ana filtra os lotes por:
      | filtro | valor                                             |
      | estado | Aberto, Prazo terminado, Intenção de cancelamento |
    Então o concurso «Obra de teste» aparece com o estado «<estado>»

    Exemplos:
      | prazo de entrega | intenção                     | estado                   |
      | 14/12/2026 17:00 | sem intenção de cancelamento | Aberto                   |
      | 01/12/2026 17:00 | sem intenção de cancelamento | Prazo terminado          |
      | não indicado     | sem intenção de cancelamento | Prazo não indicado       |
      | 14/12/2026 17:00 | a intenção de cancelamento   | Intenção de cancelamento |

  @backend
  Esquema do Cenário: O concurso mostra o prazo de entrega, ou remete para a plataforma quando o anúncio não o indica
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa
    E que o concurso «Obra de teste» tem o prazo de entrega <prazo de entrega> e sem intenção de cancelamento
    Quando a Ana abre a descoberta
    Então o concurso «Obra de teste» mostra «<prazo mostrado>»

    Exemplos:
      | prazo de entrega | prazo mostrado                                       |
      | 28/12/2026 17:00 | Prazo de entrega: 28/12/2026 17:00                   |
      | não indicado     | Prazo de entrega: o anúncio remete para a plataforma |

  @backend
  Cenário: A contagem diz quantos lotes estão listados
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação do Moinho    | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho    | 2    | Leiria   | Pombal   | Todas                                     |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Municipal de Faro  | 1    | Faro     | Faro     | Todas                                     |
    Quando a Ana abre a descoberta
    Então a descoberta mostra a contagem «3 lotes»

  @backend @system
  Cenário: Os anúncios recolhidos do Diário da República aparecem na tabela dentro do raio
    Dado que o Diário da República publicou em 02/12/2026 os anúncios de empreitada:
      | anúncio    | designação do contrato                      | local de execução                                         |
      | 28442/2026 | Requalificação da Escola Básica de Marrazes | Leiria, Leiria, União das Freguesias de Marrazes e Barosa |
      | 28470/2026 | Pavilhão Municipal de Faro                  | Faro, Faro, Todas                                         |
    Quando a recolha de 02/12/2026 corre
    Então a descoberta da Ana lista os lotes:
      | concurso                                    | lote | distância |
      | Requalificação da Escola Básica de Marrazes | 1    | 4 km      |

  Cenário: A descoberta mostra o perfil da empresa que a pesquisa usa
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
      | 1.4          | 4      |
      | 2.1          | 3      |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta
    Então a Ana vê no cabeçalho da descoberta:
      | nome        | Prumod de teste                          |
      | localização | Leiria                                   |
      | raio        | 50 km                                    |
      | alvará      | 3 subcategorias nas categorias 1.ª e 2.ª |

  Cenário: A Ana vê a tabela com os lotes dentro do raio, agrupados por concurso
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação do Moinho    | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho    | 2    | Leiria   | Pombal   | Todas                                     |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Municipal de Faro  | 1    | Faro     | Faro     | Todas                                     |
    E que o concurso «Requalificação do Moinho» tem o prazo de entrega não indicado e sem intenção de cancelamento
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta
    Então a tabela mostra apenas os concursos «Requalificação do Moinho» e «Mercado Municipal de Pombal» recolhidos
    Quando a Ana expande o grupo «Requalificação do Moinho»
    Então a Ana vê o concurso «Requalificação do Moinho» com os lotes 1 e 2
    Quando a Ana expande o grupo «Mercado Municipal de Pombal»
    Então a Ana vê o concurso «Mercado Municipal de Pombal» com o lote 1
    E a Ana vê «Prazo de entrega: o anúncio remete para a plataforma»
    E a Ana vê a contagem «3 lotes»
    Mas a Ana não vê o concurso «Pavilhão Municipal de Faro»

  Cenário: O resumo do concurso inclui lotes fora do raio
    Dado que o Prumod tem os lotes:
      | concurso                 | lote | distrito | concelho | freguesia                                 |
      | Requalificação do Moinho | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho | 2    | Faro     | Faro     | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta
    Então o resumo do concurso «Requalificação do Moinho» mostra:
      | campo                 | valor                 |
      | Lotes                 | 2 lotes · 1 na pesquisa |
      | Valor anunciado total | 440 000 €             |
      | Distrito              | Vários                |
      | Concelho              | Vários                |
      | Freguesia             | Indeterminada         |
    E a Ana vê o concurso «Requalificação do Moinho» com o lote 1

  Cenário: Sem lotes dentro do raio, a Ana vê que não há concursos para mostrar
    Dado que o Prumod tem os lotes:
      | concurso                   | lote | distrito | concelho | freguesia |
      | Pavilhão Municipal de Faro | 1    | Faro     | Faro     | Todas     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta
    Então a Ana vê «Não há concursos para mostrar»
    E a Ana vê a contagem «0 lotes»

  Cenário: Sem sessão iniciada, o servidor recusa a lista de lotes
    Dado que a Ana não tem sessão iniciada
    Quando a Ana pede a lista de lotes ao servidor
    Então o servidor recusa o pedido com o código 401

  Esquema do Cenário: Sem o acesso aprovado, o servidor recusa a lista de lotes
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso <acesso>
    E a Ana tem sessão iniciada
    Quando a Ana pede a lista de lotes ao servidor
    Então o servidor recusa o pedido com o código 403

    Exemplos:
      | acesso   |
      | pendente |
      | revogado |
