# language: pt
Funcionalidade: Filtrar os lotes por valor anunciado, entidade adjudicante e categoria
  Como [utilizador](../../ROLES.md#utilizador)
  Quero filtrar a tabela por intervalo de valor anunciado, por uma ou mais entidades adjudicantes e pelas categorias do alvará da empresa ou «Por classificar»
  Para concentrar a descoberta nas obras compatíveis com a dimensão, os donos de obra e o alvará da empresa

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Esquema do Cenário: Filtrar por valor anunciado inclui o mínimo e o máximo, e cada limite é opcional
    Dado que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | valor anunciado |
      | Arranjo do Parque Infantil                  | 1    | 50 000 €        |
      | Cemitério de Ourém                          | 1    | 150 000 €       |
      | Largo da Igreja                             | 1    | 210 000 €       |
      | Requalificação da Escola Básica de Marrazes | 1    | 412 000 €       |
      | Centro Escolar de Pombal                    | 1    | 600 000 €       |
    Quando a Ana filtra os lotes por:
      | filtro       | valor    |
      | valor mínimo | <mínimo> |
      | valor máximo | <máximo> |
    Então a tabela lista os concursos «<concursos>»

    Exemplos:
      | mínimo    | máximo    | concursos                                                                      |
      | 100 000 € | 500 000 € | Cemitério de Ourém, Largo da Igreja, Requalificação da Escola Básica de Marrazes |
      | 150 000 € | 412 000 € | Cemitério de Ourém, Largo da Igreja, Requalificação da Escola Básica de Marrazes |
      | 210 000 € | sem limite | Largo da Igreja, Requalificação da Escola Básica de Marrazes, Centro Escolar de Pombal |
      | sem limite | 150 000 € | Arranjo do Parque Infantil, Cemitério de Ourém                                 |

  @backend
  Cenário: Um lote sem valor anunciado não é escondido pelo filtro de valor
    Dado que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | valor anunciado |
      | Arranjo do Parque Infantil                  | 1    | 50 000 €        |
      | Requalificação da Escola Básica de Marrazes | 1    | 412 000 €       |
      | Obra sem preço base                         | 1    | não indicado    |
    Quando a Ana filtra os lotes por:
      | filtro       | valor     |
      | valor mínimo | 100 000 € |
      | valor máximo | 500 000 € |
    Então a tabela lista os concursos:
      | concurso                                    |
      | Obra sem preço base                         |
      | Requalificação da Escola Básica de Marrazes |
    E a linha do lote 1 do concurso «Obra sem preço base» mostra o valor «—», com ⚠ «Valor não indicado no anúncio»
    Mas a tabela não lista o concurso «Arranjo do Parque Infantil»

  @backend
  Cenário: Com o mínimo superior ao máximo, o filtro de valor não se aplica
    Dado que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | valor anunciado |
      | Arranjo do Parque Infantil                  | 1    | 50 000 €        |
      | Requalificação da Escola Básica de Marrazes | 1    | 412 000 €       |
    Quando a Ana filtra os lotes por:
      | filtro       | valor     |
      | valor mínimo | 500 000 € |
      | valor máximo | 100 000 € |
    Então a tabela lista os concursos:
      | concurso                                    |
      | Arranjo do Parque Infantil                  |
      | Requalificação da Escola Básica de Marrazes |
    E o filtro de valor não está aplicado

  @backend
  Esquema do Cenário: Um valor anunciado inválido no endereço cai para sem limite
    Quando a Ana abre a descoberta por um endereço com <campo> «<valor>»
    Então a descoberta fica sem <campo>

    Exemplos:
      | campo        | valor  |
      | valor mínimo | -100   |
      | valor mínimo | 100.50 |
      | valor mínimo | abc    |
      | valor máximo | -1     |
      | valor máximo | 250.25 |

  @backend
  Cenário: Com o mínimo superior ao máximo no assistente, a pesquisa corre sem aplicar o filtro de valor e informa-o
    Dado que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | valor anunciado |
      | Arranjo do Parque Infantil                  | 1    | 50 000 €        |
      | Requalificação da Escola Básica de Marrazes | 1    | 412 000 €       |
    Quando o assistente pesquisa os lotes com:
      | filtro       | valor     |
      | valor mínimo | 500 000 € |
      | valor máximo | 100 000 € |
    Então o resultado do assistente lista os concursos:
      | concurso                                    |
      | Arranjo do Parque Infantil                  |
      | Requalificação da Escola Básica de Marrazes |
    E o efeito do passo indica que o filtro de valor não foi aplicado

  @backend
  Esquema do Cenário: O assistente recusa um valor anunciado negativo ou decimal como pedido inválido
    Quando o assistente pesquisa os lotes com <campo> «<valor>»
    Então o pedido do assistente é recusado por «pedido inválido»

    Exemplos:
      | campo        | valor  |
      | valor mínimo | -100   |
      | valor mínimo | 100.50 |
      | valor máximo | -50    |
      | valor máximo | 250.25 |

  @backend
  Esquema do Cenário: Filtrar por uma ou mais entidades adjudicantes lista os seus lotes, e sem nenhuma entram todos
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | entidade adjudicante |
      | Requalificação da Escola Básica de Marrazes | Município de Leiria  |
      | Mercado Municipal de Pombal                 | Município de Pombal  |
      | Cemitério de Ourém                          | Município de Ourém   |
    Quando a Ana filtra os lotes por:
      | filtro               | valor        |
      | entidade adjudicante | <entidades>  |
    Então a tabela lista os concursos «<concursos>»

    Exemplos:
      | entidades                                | concursos                                                                |
      | Município de Leiria                      | Requalificação da Escola Básica de Marrazes                              |
      | Município de Leiria, Município de Pombal | Mercado Municipal de Pombal, Requalificação da Escola Básica de Marrazes |
      | nenhuma                                  | Cemitério de Ourém, Mercado Municipal de Pombal, Requalificação da Escola Básica de Marrazes |

  @backend
  Cenário: As opções de entidade adjudicante mostram só as dos lotes que passam os outros filtros, com contagem e por ordem alfabética
    Dado que o Prumod tem os concursos:
      | concurso                  | entidade adjudicante          | distrito | concelho | freguesia                                 |
      | Obra A                    | Município de Pombal           | Leiria   | Pombal   | Todas                                     |
      | Obra B                    | Infraestruturas de Portugal   | Leiria   | Pombal   | Todas                                     |
      | Obra C                    | Município de Leiria           | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Obra D                    | Águas do Centro Litoral       | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Obra E                    | Município de Leiria           | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    Quando a Ana filtra os lotes por:
      | filtro | valor                          |
      | locais | freguesia de Marrazes e Barosa |
    Então as opções de entidade adjudicante são, por esta ordem:
      | entidade adjudicante    | lotes |
      | Águas do Centro Litoral | 1     |
      | Município de Leiria     | 2     |
    Mas as opções de entidade adjudicante não incluem «Município de Pombal»
    E as opções de entidade adjudicante não incluem «Infraestruturas de Portugal»

  @backend
  Cenário: Escolher uma entidade adjudicante não esconde as outras opções de entidade adjudicante
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | entidade adjudicante |
      | Requalificação da Escola Básica de Marrazes | Município de Leiria  |
      | Mercado Municipal de Pombal                 | Município de Pombal  |
    Quando a Ana filtra os lotes por:
      | filtro               | valor               |
      | entidade adjudicante | Município de Leiria |
    Então as opções de entidade adjudicante são, por esta ordem:
      | entidade adjudicante | lotes |
      | Município de Leiria  | 1     |
      | Município de Pombal  | 1     |
    E a tabela lista os concursos:
      | concurso                                    |
      | Requalificação da Escola Básica de Marrazes |

  @backend
  Cenário: Uma entidade adjudicante escolhida mantém-se na lista com 0 lotes quando outro filtro a esvazia
    Dado que o Prumod tem os concursos:
      | concurso                                    | entidade adjudicante | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | Município de Leiria  | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | Município de Pombal  | Leiria   | Pombal   | Todas                                     |
    Quando a Ana filtra os lotes por:
      | filtro               | valor               |
      | distância            | 10 km               |
      | entidade adjudicante | Município de Pombal |
    Então as opções de entidade adjudicante são, por esta ordem:
      | entidade adjudicante | lotes |
      | Município de Leiria  | 1     |
      | Município de Pombal  | 0     |
    E a tabela não lista nenhum lote

  @backend
  Cenário: Um identificador desconhecido de entidade adjudicante sai do filtro
    Dado que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», da entidade «Município de Leiria», com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    Quando a Ana abre a descoberta com um identificador desconhecido no filtro de entidade adjudicante
    Então o filtro de entidade adjudicante fica vazio
    E a tabela lista os concursos:
      | concurso                                    |
      | Requalificação da Escola Básica de Marrazes |

  @backend
  Esquema do Cenário: O filtro de categoria oferece as categorias do alvará e «Por classificar», e filtra por uma ou mais
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
      | 2.1          | 4      |
      | 3.1          | 3      |
      | 5.1          | 2      |
    E que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | categoria do CPV                                                    |
      | Requalificação da Escola Básica de Marrazes | 1    | Edifícios e património construído                                   |
      | Pavimentação da Estrada Nacional            | 1    | Vias de comunicação, obras de urbanização e outras infraestruturas  |
      | Posto de Transformação                      | 1    | Instalações elétricas e mecânicas                                   |
      | Obra Sem Categoria                          | 1    | Por classificar                                                     |
    Quando a Ana filtra os lotes por:
      | filtro    | valor        |
      | categoria | <categorias> |
    Então as opções do filtro de categoria são:
      | categoria                                                              |
      | 1.ª Edifícios e património construído                                  |
      | 2.ª Vias de comunicação, obras de urbanização e outras infraestruturas |
      | 3.ª Obras hidráulicas                                                  |
      | 5.ª Outros trabalhos                                                   |
      | Por classificar                                                        |
    Mas as opções do filtro de categoria não incluem «4.ª Instalações elétricas e mecânicas»
    E a tabela lista os concursos «<concursos>»

    Exemplos:
      | categorias                                             | concursos                                                                                   |
      | 1.ª Edifícios e património construído                  | Requalificação da Escola Básica de Marrazes                                                 |
      | 1.ª Edifícios e património construído, Por classificar | Obra Sem Categoria, Requalificação da Escola Básica de Marrazes                             |
      | nenhuma                                                | Obra Sem Categoria, Pavimentação da Estrada Nacional, Posto de Transformação, Requalificação da Escola Básica de Marrazes |

  @backend
  Cenário: Com o alvará vazio, o filtro de categoria oferece apenas «Por classificar»
    Dado que a empresa tem o alvará vazio
    E que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | categoria do CPV                  |
      | Requalificação da Escola Básica de Marrazes | 1    | Edifícios e património construído |
      | Obra Sem Categoria                          | 1    | Por classificar                   |
    Quando a Ana filtra os lotes por:
      | filtro    | valor           |
      | categoria | Por classificar |
    Então as opções do filtro de categoria são:
      | categoria       |
      | Por classificar |
    E a tabela lista os concursos:
      | concurso           |
      | Obra Sem Categoria |

  @backend
  Cenário: Uma categoria no endereço fora do alvará da empresa sai do filtro
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
    E que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», com o lote 1 em Leiria, Leiria, Marrazes e Barosa e categoria do CPV «Edifícios e património construído»
    Quando a Ana abre a descoberta com a categoria «4.ª Instalações elétricas e mecânicas» no endereço
    Então o filtro de categoria fica vazio
    E a tabela lista os concursos:
      | concurso                                    |
      | Requalificação da Escola Básica de Marrazes |

  @backend
  Cenário: Limpar os filtros retira o valor, as entidades adjudicantes e as categorias, mantendo a ordem
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
    E que a Ana ordenou a descoberta por prazo de entrega
    E que a Ana filtrou os lotes por:
      | filtro               | valor                                 |
      | valor mínimo         | 100 000 €                             |
      | valor máximo         | 500 000 €                             |
      | entidade adjudicante | Município de Leiria                   |
      | categoria            | 1.ª Edifícios e património construído |
    Quando a Ana limpa os filtros
    Então a descoberta fica sem valor, sem entidades adjudicantes e sem categorias
    E a descoberta continua ordenada por prazo de entrega

  @backend
  Cenário: O assistente pesquisa lotes por valor, entidade adjudicante e categoria, traduzindo os nomes pelas opções oferecidas
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
      | 2.1          | 4      |
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | entidade adjudicante | valor anunciado | categoria do CPV                                                   |
      | Requalificação da Escola Básica de Marrazes | Município de Leiria  | 412 000 €       | Edifícios e património construído                                  |
      | Largo da Igreja                             | Município de Leiria  | 210 000 €       | Vias de comunicação, obras de urbanização e outras infraestruturas |
      | Cemitério de Ourém                          | Município de Ourém   | 150 000 €       | Edifícios e património construído                                  |
    Quando o assistente pesquisa os lotes com:
      | filtro               | valor                                 |
      | valor mínimo         | 100 000 €                             |
      | valor máximo         | 500 000 €                             |
      | entidade adjudicante | Município de Leiria                   |
      | categoria            | 1.ª Edifícios e património construído |
    Então o resultado do assistente lista os concursos:
      | concurso                                    |
      | Requalificação da Escola Básica de Marrazes |

  @backend
  Cenário: O assistente recusa um nome de entidade adjudicante ambíguo e devolve os candidatos
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | entidade adjudicante |
      | Escola Básica de Marrazes   | Município de Leiria  |
      | Mercado Municipal de Pombal | Município de Pombal  |
    Quando o assistente pesquisa os lotes com a entidade adjudicante «Município»
    Então o pedido do assistente é recusado por «pedido ambíguo», com as entidades «Município de Leiria» e «Município de Pombal»

  @backend
  Esquema do Cenário: O assistente recusa uma entidade adjudicante ou categoria fora das opções oferecidas
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
    E que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», da entidade «Município de Leiria», com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    Quando o assistente pesquisa os lotes com <filtro> «<valor>»
    Então o pedido do assistente é recusado por «pedido inválido»

    Exemplos:
      | filtro                 | valor                                 |
      | a entidade adjudicante | Município de Faro                     |
      | a categoria            | 4.ª Instalações elétricas e mecânicas |

  @backend
  Cenário: O assistente recusa uma entidade adjudicante excluída pelos outros filtros e devolve as opções oferecidas
    Dado que o Prumod tem os concursos:
      | concurso                                    | entidade adjudicante | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | Município de Leiria  | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | Município de Pombal  | Leiria   | Pombal   | Todas                                     |
    Quando o assistente pesquisa os lotes com:
      | filtro               | valor               |
      | distância            | 10 km               |
      | entidade adjudicante | Município de Pombal |
    Então o pedido do assistente é recusado por «pedido inválido», com as entidades oferecidas «Município de Leiria»

  Cenário: Os campos de valor anunciado sugerem 50 000, 100 000, 200 000 e 500 000 €
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta
    Então a Ana vê nos campos de valor anunciado as sugestões:
      | valor     |
      | 50 000 €  |
      | 100 000 € |
      | 200 000 € |
      | 500 000 € |

  Cenário: Quando o mínimo é superior ao máximo, aparece o aviso e o filtro de valor não se aplica
    Dado que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | valor anunciado |
      | Arranjo do Parque Infantil                  | 1    | 50 000 €        |
      | Requalificação da Escola Básica de Marrazes | 1    | 412 000 €       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana filtra os lotes por:
      | filtro       | valor     |
      | valor mínimo | 500 000 € |
      | valor máximo | 100 000 € |
    Então a Ana vê a mensagem «O mínimo é superior ao máximo.»
    E a Ana vê o concurso «Arranjo do Parque Infantil» com o lote 1
    E a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1

  Esquema do Cenário: Um valor que o campo não consegue ler mostra uma mensagem, e o filtro de valor não se aplica
    Dado que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | valor anunciado |
      | Arranjo do Parque Infantil                  | 1    | 50 000 €        |
      | Requalificação da Escola Básica de Marrazes | 1    | 412 000 €       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana filtra os lotes por:
      | filtro       | valor   |
      | valor mínimo | <texto> |
    Então a Ana vê a mensagem «Valor não reconhecido: escreva só algarismos, em euros inteiros.»
    E a Ana vê o concurso «Arranjo do Parque Infantil» com o lote 1
    E a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1

    Exemplos:
      | texto   |
      | 100.000 |
      | 100,5   |

  Esquema do Cenário: Um valor que o campo não consegue ler mostra uma mensagem e mantém o limite já aplicado, e um campo vazio retira-o
    Dado que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | valor anunciado |
      | Arranjo do Parque Infantil                  | 1    | 50 000 €        |
      | Requalificação da Escola Básica de Marrazes | 1    | 412 000 €       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro       | valor     |
      | valor mínimo | 100 000 € |
    Quando a Ana filtra os lotes por:
      | filtro       | valor   |
      | valor mínimo | <texto> |
    Então a Ana vê a mensagem «Valor não reconhecido: escreva só algarismos, em euros inteiros.»
    E a tabela lista só o concurso «Requalificação da Escola Básica de Marrazes»

    Exemplos:
      | texto   |
      | 100.000 |
      | 100,5   |

  Cenário: Apagar o valor mínimo retira o limite que estava aplicado
    Dado que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | valor anunciado |
      | Arranjo do Parque Infantil                  | 1    | 50 000 €        |
      | Requalificação da Escola Básica de Marrazes | 1    | 412 000 €       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro       | valor     |
      | valor mínimo | 100 000 € |
    Quando a Ana filtra os lotes por:
      | filtro       | valor      |
      | valor mínimo | sem limite |
    Então a Ana vê o concurso «Arranjo do Parque Infantil» com o lote 1
    E a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1

  Cenário: A Ana filtra por entidade adjudicante e vê a entidade escolhida manter-se com 0 lotes quando outro filtro a esvazia
    Dado que o Prumod tem os concursos:
      | concurso                                    | entidade adjudicante | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | Município de Leiria  | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | Município de Pombal  | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro               | valor               |
      | entidade adjudicante | Município de Pombal |
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 10 km |
    Então a Ana vê «Não há concursos para mostrar»
    E a Ana vê «Município de Pombal» escolhido no filtro de entidade adjudicante com 0 lotes

  Cenário: A Ana vê só as categorias do alvará da empresa e «Por classificar» e filtra por categoria
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
      | 2.1          | 4      |
      | 3.1          | 3      |
      | 5.1          | 2      |
    E que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | lote | categoria do CPV                                                   |
      | Requalificação da Escola Básica de Marrazes | 1    | Edifícios e património construído                                  |
      | Largo da Igreja                             | 1    | Vias de comunicação, obras de urbanização e outras infraestruturas |
      | Obra Sem Categoria                          | 1    | Por classificar                                                    |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana filtra os lotes por:
      | filtro    | valor                                 |
      | categoria | 1.ª Edifícios e património construído |
    Então a Ana vê no filtro de categoria as opções:
      | categoria                                                              |
      | 1.ª Edifícios e património construído                                  |
      | 2.ª Vias de comunicação, obras de urbanização e outras infraestruturas |
      | 3.ª Obras hidráulicas                                                  |
      | 5.ª Outros trabalhos                                                   |
      | Por classificar                                                        |
    Mas a Ana não vê «4.ª Instalações elétricas e mecânicas» no filtro de categoria
    E a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1
    Mas a Ana não vê o concurso «Largo da Igreja»
    E a Ana não vê o concurso «Obra Sem Categoria»

  Cenário: Os filtros de valor, entidade adjudicante e categoria ficam no endereço e mantêm-se ao recarregar a página
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | entidade adjudicante | valor anunciado | categoria do CPV                  |
      | Requalificação da Escola Básica de Marrazes | Município de Leiria  | 412 000 €       | Edifícios e património construído |
      | Cemitério de Ourém                          | Município de Ourém   | 150 000 €       | Edifícios e património construído |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro               | valor                                 |
      | valor mínimo         | 100 000 €                             |
      | valor máximo         | 500 000 €                             |
      | entidade adjudicante | Município de Leiria                   |
      | categoria            | 1.ª Edifícios e património construído |
    Quando a Ana recarrega a página
    Então a Ana vê o filtro de valor anunciado entre 100 000 € e 500 000 €
    E a Ana vê «Município de Leiria» escolhido no filtro de entidade adjudicante
    E a Ana vê «1.ª Edifícios e património construído» escolhida no filtro de categoria
    E a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1
    Mas a Ana não vê o concurso «Cemitério de Ourém»
