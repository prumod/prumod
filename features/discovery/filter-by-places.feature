# language: pt
Funcionalidade: Filtrar os lotes por locais
  Como [utilizador](../../ROLES.md#utilizador)
  Quero ver numa árvore os locais dentro do raio, com quantos lotes tem cada um, e filtrar a tabela pelos locais que escolho
  Para comentar uma zona sem perder o que estou a ver, e para o assistente pesquisar por locais

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: A árvore de locais lista os locais dentro do raio, com o número de lotes de cada um
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
      | Centro de Saúde de Soure                    | 1    | Coimbra  | Soure    | Todas                                     |
      | Pavilhão Municipal de Faro                  | 1    | Faro     | Faro     | Todas                                     |
    Quando a Ana abre a descoberta
    Então a árvore de locais mostra:
      | local                          | lotes |
      | Todo o país                    | 0     |
      | distrito de Leiria             | 2     |
      | concelho de Leiria             | 1     |
      | freguesia de Marrazes e Barosa | 1     |
      | concelho de Pombal             | 1     |
      | Todo o concelho de Pombal      | 1     |
      | distrito de Coimbra            | 1     |
      | concelho de Soure              | 1     |
    Mas a árvore de locais não mostra «distrito de Faro»

  @backend
  Cenário: Um concelho mostra quantos dos seus locais dentro do raio têm lotes
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas     |
      | Obra de Vermoil             | 1    | Leiria   | Pombal   | Vermoil   |
    Quando a Ana abre a descoberta
    Então a árvore de locais mostra o concelho de Pombal com 2 lotes e «2 de 19» locais com lotes

  @backend
  Cenário: Um local sem lotes aparece na árvore com 0 lotes, quando o filtro de distância o deixa de fora
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 20 km |
    Então a árvore de locais mostra:
      | local              | lotes |
      | concelho de Pombal | 0     |
      | concelho de Leiria | 1     |

  @backend
  Cenário: O filtro de local não muda as contagens da árvore
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana filtrou os lotes por:
      | filtro | valor            |
      | locais | concelho de Leiria |
    Quando a Ana abre a descoberta
    Então a árvore de locais mostra:
      | local              | lotes |
      | concelho de Pombal | 1     |
      | distrito de Leiria | 2     |
    E a tabela lista os concursos:
      | concurso                                    |
      | Requalificação da Escola Básica de Marrazes |

  @backend
  Esquema do Cenário: Um local escolhido lista os lotes que estão nele ou abaixo dele
    Dado que o Prumod tem os lotes:
      | concurso                          | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1 | Leiria | Leiria  | União das freguesias de Marrazes e Barosa |
      | Obra de Leiria                    | 1    | Leiria   | Leiria   | Todas                                     |
      | Mercado Municipal de Pombal       | 1    | Leiria   | Pombal   | Todas                                     |
      | Obra de Coimbra                   | 1    | Coimbra  | Todos    | Todas                                     |
      | Manutenção de edifícios do Estado | 1    | Todos    | Todos    | Todas                                     |
    Quando a Ana filtra os lotes por:
      | filtro | valor     |
      | locais | <locais>  |
    Então a tabela lista os concursos «<concursos>»

    Exemplos:
      | locais                         | concursos                                                              |
      | freguesia de Marrazes e Barosa | Requalificação da Escola Básica de Marrazes                            |
      | Todo o concelho de Leiria      | Obra de Leiria                                                         |
      | concelho de Leiria             | Requalificação da Escola Básica de Marrazes, Obra de Leiria            |
      | distrito de Leiria             | Requalificação da Escola Básica de Marrazes, Obra de Leiria, Mercado Municipal de Pombal |
      | distrito de Coimbra            | Obra de Coimbra                                                        |
      | Todo o país                    | Manutenção de edifícios do Estado                                      |

  @backend
  Cenário: Um lote sem local conhecido não sai com o filtro de local
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» com o local «Vários locais»
    E que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas     |
    Quando a Ana filtra os lotes por:
      | filtro | valor               |
      | locais | distrito de Coimbra |
    Então a tabela lista os concursos:
      | concurso      |
      | Obra de teste |

  @backend
  Cenário: Limpar os filtros também retira o filtro de local
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana filtrou os lotes por:
      | filtro | valor              |
      | locais | concelho de Pombal |
    Quando a Ana limpa os filtros
    Então a tabela lista os concursos:
      | concurso                                    |
      | Mercado Municipal de Pombal                 |
      | Requalificação da Escola Básica de Marrazes |
    E a descoberta não tem filtro de local

  @backend
  Cenário: Se o raio descer para longe de um local, esse local sai do filtro de local
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana filtrou os lotes por:
      | filtro | valor              |
      | locais | concelho de Soure |
    E que o raio de pesquisa da empresa desce para 20 km
    Quando a Ana abre a descoberta
    Então a descoberta não tem filtro de local
    E a tabela lista os concursos:
      | concurso                                    |
      | Requalificação da Escola Básica de Marrazes |

  @backend
  Cenário: O assistente pesquisa os lotes de um concelho dentro do raio, pelo código do local
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    Quando o assistente pesquisa os lotes nos locais com os códigos «1015»
    Então o resultado do assistente lista os concursos:
      | concurso                    |
      | Mercado Municipal de Pombal |

  @backend
  Cenário: O assistente recusa um código de local que não existe
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas     |
    Quando o assistente pesquisa os lotes nos locais com os códigos «9999»
    Então o pedido do assistente é recusado por «pedido inválido»

  @backend
  Cenário: O assistente recusa um local que está fora do raio
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas     |
    Quando o assistente pesquisa os lotes nos locais com os códigos «08»
    Então o pedido do assistente é recusado por «local fora do raio»

  @backend
  Esquema do Cenário: O assistente pesquisa os lotes de um local dentro do raio pelo seu nome
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    Quando o assistente pesquisa os lotes no local «<local>»
    Então o resultado do assistente lista os concursos «<concursos>»

    Exemplos:
      | local                     | concursos                                                                |
      | concelho de Pombal        | Mercado Municipal de Pombal                                              |
      | Todo o concelho de Pombal | Mercado Municipal de Pombal                                              |
      | marrazes e barosa         | Requalificação da Escola Básica de Marrazes                              |
      | distrito de Leiria        | Mercado Municipal de Pombal, Requalificação da Escola Básica de Marrazes |

  @backend
  Cenário: O assistente recusa um nome que serve a mais de um local dentro do raio, e diz quais são
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas     |
    Quando o assistente pesquisa os lotes no local «Pombal»
    Então o pedido do assistente é recusado por «pedido ambíguo», com os locais «concelho de Pombal» e «freguesia de Pombal (concelho de Pombal)»

  @backend
  Esquema do Cenário: O assistente recusa o nome de um local que não conhece ou que está fora do raio
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas     |
    Quando o assistente pesquisa os lotes no local «<local>»
    Então o pedido do assistente é recusado por «<motivo>»

    Exemplos:
      | local     | motivo             |
      | Atlântida | pedido inválido    |
      | Faro      | local fora do raio |

  Cenário: A árvore de locais mostra os locais dentro do raio com os seus lotes, e marca os que não têm nenhum
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro    | valor |
      | distância | 20 km |
    Quando a Ana abre o filtro de locais
    Então a Ana vê a árvore de locais começar por «Todo o país»
    E a Ana vê «sem lotes» no concelho de Pombal
    E a Ana vê «1 lote» no concelho de Leiria

  Cenário: Marcar um concelho na árvore marca os seus locais e não muda a tabela
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre o filtro de locais
    E a Ana marca o concelho de Pombal na árvore de locais
    Então a Ana vê marcado «Todo o concelho de Pombal»
    E a Ana vê marcada «freguesia de Pombal»
    E a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1
    E a Ana vê o concurso «Mercado Municipal de Pombal» com o lote 1
    E a Ana não vê filtro de locais

  Cenário: Filtrar por estes locais filtra a tabela e esvazia a seleção
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre o filtro de locais
    E a Ana marca o concelho de Pombal na árvore de locais
    E a Ana filtra a tabela por estes locais
    Então a Ana vê o concurso «Mercado Municipal de Pombal» com o lote 1
    Mas a Ana não vê o concurso «Requalificação da Escola Básica de Marrazes»
    E a Ana vê o filtro de locais «Pombal»
    E a Ana não tem locais marcados na árvore

  Cenário: Retirar o filtro de locais mostra de novo todos os lotes
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro | valor              |
      | locais | concelho de Pombal |
    Quando a Ana retira o filtro de locais
    Então a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1
    E a Ana vê o concurso «Mercado Municipal de Pombal» com o lote 1
    E a Ana não vê filtro de locais

  Cenário: O filtro de locais fica no endereço e mantém-se ao recarregar a página
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro | valor              |
      | locais | concelho de Pombal |
    Quando a Ana recarrega a página
    Então a Ana vê o filtro de locais «Pombal»
    E a Ana vê o concurso «Mercado Municipal de Pombal» com o lote 1
    Mas a Ana não vê o concurso «Requalificação da Escola Básica de Marrazes»
