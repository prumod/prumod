# language: pt
Funcionalidade: Comparar de 2 a 4 lotes
  Como [utilizador](../../ROLES.md#utilizador)
  Quero comparar de 2 a 4 lotes lado a lado, com o local e a distância, a categoria, o valor, a execução, a entrega e a plataforma
  Para escolher entre concursos sem abrir cada um

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Comparar dois lotes mostra para cada um o local e a distância, a categoria, o valor, a execução, a entrega e a plataforma
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem os lotes:
      | concurso                  | lote | distrito | concelho | freguesia                                 | valor anunciado | prazo de execução | prazo de entrega | plataforma | categoria                             |
      | Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa | 412 000 €       | 180 dias          | 14/12/2026 17:00 | AcinGov    | 1.ª Edifícios e património construído |
      | Requalificação do Moinho  | 1    | Leiria   | Pombal   | Todas                                     | 210 000 €       | 240 dias          | 21/12/2026 12:00 | AcinGov    | 3.ª Obras hidráulicas                 |
    Quando o catálogo de ações executa «compareLotes» com o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Requalificação do Moinho»
    Então o passo termina com o resultado «applied»
    E a comparação tem os 2 lotes com:
      | campo             | Escola Básica de Marrazes              | Requalificação do Moinho  |
      | local e distância | Marrazes e Barosa (Leiria), 4 km       | Concelho de Pombal, 23 km |
      | categoria         | 1.ª Edifícios e património construído  | 3.ª Obras hidráulicas     |
      | valor             | 412 000 €                              | 210 000 €                 |
      | execução          | 180 dias                               | 240 dias                  |
      | entrega           | 14/12/2026 17:00                       | 21/12/2026 12:00          |
      | plataforma        | AcinGov                                | AcinGov                   |

  @backend
  Cenário: A comparação marca o concurso cujo prazo de entrega terminou e o lote sem valor anunciado
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem os lotes:
      | concurso                  | lote | distrito | concelho | freguesia                                 | valor anunciado | prazo de execução | prazo de entrega | plataforma | categoria                             |
      | Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa | 412 000 €       | 180 dias          | 14/12/2026 17:00 | AcinGov    | 1.ª Edifícios e património construído |
      | Requalificação do Moinho  | 1    | Leiria   | Pombal   | Todas                                     | não indicado    | 240 dias          | 01/12/2026 17:00 | AcinGov    | 3.ª Obras hidráulicas                 |
    Quando o catálogo de ações executa «compareLotes» com o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Requalificação do Moinho»
    Então o passo termina com o resultado «applied»
    E a comparação tem os 2 lotes com:
      | campo  | Escola Básica de Marrazes | Requalificação do Moinho          |
      | estado | Aberto                    | Prazo terminado                   |
      | valor  | 412 000 €                 | — ⚠ Valor não indicado no anúncio |

  @backend
  Esquema do Cenário: O assistente não compara <n> lotes, porque a comparação aceita 2 a 4
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho    | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Desportivo         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Leiria | Leiria   | Leiria   | Todas                                     |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    Quando o catálogo de ações executa «compareLotes» com os primeiros <n> lotes
    Então o passo é recusado com o motivo «comparisonSize»
    E nenhuma comparação fica aberta

    Exemplos:
      | n |
      | 1 |
      | 5 |

  @backend
  Cenário: Um lote fora do raio não se compara
    Dado que o Prumod tem o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Biblioteca Municipal de Coimbra», a 62 km
    Quando o catálogo de ações executa «compareLotes» com os dois lotes
    Então o passo é recusado com o motivo «outsideRadius»
    E nenhuma comparação fica aberta

  @backend
  Cenário: Um filtro que esconde um lote não impede o assistente de o comparar, e a tabela não muda
    Dado que o Prumod tem o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Requalificação do Moinho», em Leiria e em Pombal
    E que a vista atual filtra por distância até 5 km
    Quando o catálogo de ações executa «compareLotes» com os dois lotes
    Então o passo termina com o resultado «applied»
    E a tabela lista só o concurso «Escola Básica de Marrazes»

  @backend
  Cenário: O assistente fecha a comparação aberta
    Dado que a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Requalificação do Moinho» está aberta
    Quando o catálogo de ações executa «closeComparison»
    Então o passo termina com o resultado «applied»
    E nenhuma comparação fica aberta

  Esquema do Cenário: Comparar <n> lotes pela barra de seleção mostra os <n> lotes
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho    | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Desportivo         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Leiria | Leiria   | Leiria   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    Quando a Ana seleciona os primeiros <n> lotes da tabela e clica em «Comparar» na barra de seleção
    Então a comparação mostra os <n> lotes
    E a seleção de lotes fica vazia

    Exemplos:
      | n |
      | 2 |
      | 4 |

  Cenário: «Comparar» fica desativado com 1 lote e com 5 lotes selecionados
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho    | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Desportivo         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Leiria | Leiria   | Leiria   | Todas                                     |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    Quando a Ana clica no lote 1 de «Escola Básica de Marrazes»
    Então «Comparar» está desativado na barra de seleção
    Quando a Ana seleciona os 5 lotes com Ctrl+A
    Então «Comparar» está desativado na barra de seleção

  Cenário: Enter com 2 a 4 lotes selecionados abre a comparação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa, e o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    E a Ana faz Ctrl+clique no lote 1 de «Requalificação do Moinho»
    Quando a Ana prime Enter
    Então a comparação mostra os 2 lotes
    E a seleção de lotes fica vazia

  Cenário: Enter com 5 lotes selecionados mostra «Comparar aceita 2 a 4 lotes»
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho    | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Desportivo         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Leiria | Leiria   | Leiria   | Todas                                     |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está na tabela de lotes
    E a Ana selecionou os 5 lotes com Ctrl+A
    Quando a Ana prime Enter
    Então a Ana vê o aviso «Comparar aceita 2 a 4 lotes»
    E a comparação não abre
    E os 5 lotes continuam selecionados

  Cenário: O aviso «Comparar aceita 2 a 4 lotes» desaparece quando a seleção muda
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho    | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Desportivo         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Leiria | Leiria   | Leiria   | Todas                                     |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está na tabela de lotes
    E a Ana selecionou os 5 lotes com Ctrl+A
    E a Ana prime Enter
    Quando a Ana faz Ctrl+clique no lote 1 de «Pavilhão Desportivo»
    Então a Ana já não vê o aviso «Comparar aceita 2 a 4 lotes»

  Cenário: O aviso «Comparar aceita 2 a 4 lotes» não volta ao selecionar outra vez os mesmos 5 lotes
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho    | Leiria   | Pombal   | Todas                                     |
      | Pavilhão Desportivo         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Leiria | Leiria   | Leiria   | Todas                                     |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está na tabela de lotes
    E a Ana selecionou os 5 lotes com Ctrl+A
    E a Ana prime Enter
    E a Ana faz Ctrl+clique no lote 1 de «Pavilhão Desportivo»
    Quando a Ana prime Ctrl+A
    Então a Ana já não vê o aviso «Comparar aceita 2 a 4 lotes»

  Cenário: Abrir a comparação fecha o concurso em consulta
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa, e o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana abriu o concurso «Escola Básica de Marrazes»
    E a Ana selecionou o lote 1 de «Requalificação do Moinho» e fez Ctrl+clique no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana clica em «Comparar» na barra de seleção
    Então a comparação mostra os 2 lotes
    E a consulta do concurso «Escola Básica de Marrazes» está fechada

  Cenário: Alterar um filtro fecha a comparação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa, e o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Requalificação do Moinho» está aberta
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 5 km  |
    Então a comparação fecha-se
    E a tabela lista só o concurso «Escola Básica de Marrazes»

  Cenário: Voltar atrás no navegador fecha a comparação e mantém os filtros e a ordem
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa, e o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana ordenou a descoberta por prazo de entrega
    E que a vista atual filtra por distância até 30 km
    E a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Requalificação do Moinho» está aberta
    Quando a Ana volta atrás no navegador
    Então a comparação fecha-se
    E a Ana vê a descoberta ordenada por prazo de entrega
    E a Ana vê o filtro de distância em 30 km

  Cenário: Voltar atrás no navegador, depois de alterar a ordem com a comparação aberta, fecha a comparação e mantém a ordem
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa, e o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Requalificação do Moinho» está aberta
    Quando a Ana ordena a descoberta por prazo de entrega
    E a Ana volta atrás no navegador
    Então a comparação fecha-se
    E a Ana vê a descoberta ordenada por prazo de entrega

  Cenário: Recarregar a página mantém a comparação aberta
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa, e o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Requalificação do Moinho» está aberta
    Quando a Ana recarrega a página
    Então a comparação mostra os 2 lotes

  Cenário: Uma comparação com um lote fora do raio não abre e diz porquê
    Dado que o Prumod tem o lote 1 de «Escola Básica de Marrazes» em Leiria, Leiria, Marrazes e Barosa, e o lote 1 de «Biblioteca Municipal de Coimbra», a 62 km
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta com a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Biblioteca Municipal de Coimbra» no endereço
    Então a comparação não abre
    E a descoberta mostra a recusa «Um lote da comparação está fora do raio de pesquisa de 50 km»
    E o endereço da descoberta deixa de levar a comparação
