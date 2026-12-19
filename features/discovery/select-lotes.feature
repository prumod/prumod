# language: pt
Funcionalidade: Selecionar lotes e agir pela barra de seleção
  Como [utilizador](../../ROLES.md#utilizador)
  Quero selecionar lotes com os gestos e atalhos do Explorador de Ficheiros do Windows 11 e agir sobre eles numa barra visível, só com o teclado ou com o rato
  Para abrir, comparar ou preparar contexto sobre um ou vários lotes sem interferir com a escrita

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Esquema do Cenário: O assistente altera a seleção de lotes listados em modo substituir, acrescentar e retirar
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    |
      | Escola Básica de Marrazes   |
      | Requalificação do Moinho    |
      | Pavilhão Desportivo         |
    E que a seleção de lotes atual tem «<antes>»
    Quando o assistente executa a seleção de lotes «<lotes>» em modo «<modo>»
    Então o passo de seleção termina com o resultado «applied»
    E a seleção de lotes passa a ter «<depois>»

    Exemplos:
      | antes                     | lotes                                       | modo       | depois                                      |
      | Escola Básica de Marrazes | Requalificação do Moinho                    | substituir | Requalificação do Moinho                    |
      | Escola Básica de Marrazes | Requalificação do Moinho                    | acrescentar | Escola Básica de Marrazes, Requalificação do Moinho |
      | Escola Básica de Marrazes, Requalificação do Moinho | Escola Básica de Marrazes | retirar    | Requalificação do Moinho                    |

  @backend
  Cenário: O assistente recusa selecionar um lote que não está listado
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a vista atual filtra por distância até 10 km
    Quando o assistente executa a seleção do lote 1 de «Mercado Municipal de Pombal» em modo «substituir»
    Então o passo de seleção é recusado com o motivo «notListed»
    E a seleção de lotes continua vazia

  @backend
  Cenário: O assistente recusa atomicamente selecionar uma mistura de lotes listados e não listados, mantendo a seleção anterior
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo         | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a vista atual filtra por distância até 10 km
    E que a seleção de lotes atual tem «Escola Básica de Marrazes»
    Quando o assistente executa a seleção dos lotes «Pavilhão Desportivo, Mercado Municipal de Pombal» em modo «substituir»
    Então o passo de seleção é recusado com o motivo «notListed»
    E a seleção de lotes continua apenas com «Escola Básica de Marrazes»

  @backend
  Cenário: Limpar a seleção de lotes pelo assistente esvazia só os lotes e mantém a seleção de locais
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a seleção de lotes atual tem «Escola Básica de Marrazes»
    E que a seleção de locais atual tem «concelho de Leiria»
    Quando o assistente limpa a seleção de lotes
    Então o passo de limpar seleção termina com o resultado «applied»
    E a seleção de lotes fica vazia
    E a seleção de locais mantém «concelho de Leiria»

  @backend
  Cenário: Filtrar a lista pelo assistente retira da seleção os lotes que deixam de estar listados
    Dado que o Prumod tem os concursos:
      | concurso                  | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho  | Leiria   | Pombal   | Todas                                     |
    E que a seleção de lotes atual tem «Escola Básica de Marrazes» e «Requalificação do Moinho»
    Quando o assistente aplica o filtro de distância até 5 km
    Então a seleção de lotes fica apenas com «Escola Básica de Marrazes»

  Cenário: Clicar num lote seleciona-o e substitui a seleção anterior sem alterar os lotes listados
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Requalificação do Moinho  |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana clica no lote 1 de «Requalificação do Moinho»
    Então só o lote 1 de «Requalificação do Moinho» está selecionado
    E a tabela continua a listar «Escola Básica de Marrazes» e «Requalificação do Moinho»
    E a consulta não está aberta

  Cenário: Abrir um concurso pela tabela continua disponível por duplo clique no lote ou pelo botão «Consultar»
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    Quando a Ana faz duplo clique no lote 1 de «Escola Básica de Marrazes»
    Então a consulta mostra o concurso «Escola Básica de Marrazes»

  Cenário: O cabeçalho de um concurso com lotes não é selecionável
    Dado que o Prumod tem os lotes:
      | concurso                 | lote | distrito | concelho | freguesia                                 |
      | Requalificação do Moinho | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho | 2    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    Quando a Ana clica no cabeçalho do grupo «Requalificação do Moinho»
    Então nenhum lote fica selecionado

  Cenário: Ctrl+clique alterna um lote na seleção
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Requalificação do Moinho  |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana faz Ctrl+clique no lote 1 de «Requalificação do Moinho»
    Então os lotes selecionados são o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Requalificação do Moinho»

  Cenário: Shift+clique seleciona o intervalo de lotes entre o lote âncora e o lote clicado
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa, publicados em 02/12/2026:
      | concurso                    |
      | Escola Básica de Marrazes   |
      | Mercado Municipal de Pombal |
      | Pavilhão Desportivo         |
      | Requalificação do Moinho    |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana faz Shift+clique no lote 1 de «Pavilhão Desportivo»
    Então os lotes selecionados são os de «Escola Básica de Marrazes», «Mercado Municipal de Pombal» e «Pavilhão Desportivo»
    Mas o lote 1 de «Requalificação do Moinho» não está selecionado

  Cenário: As setas ↑ e ↓ movem o foco e substituem a seleção
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa, publicados em 02/12/2026:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está no lote 1 de «Escola Básica de Marrazes», que está selecionado
    Quando a Ana prime ↓
    Então o foco está no lote 1 de «Pavilhão Desportivo»
    E só o lote 1 de «Pavilhão Desportivo» está selecionado

  Cenário: Shift+↓ estende a seleção de lotes por intervalo
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa, publicados em 02/12/2026:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
      | Requalificação do Moinho  |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está no lote 1 de «Escola Básica de Marrazes», que está selecionado
    Quando a Ana prime Shift+↓
    Então os lotes selecionados são os de «Escola Básica de Marrazes» e «Pavilhão Desportivo»

  Cenário: Ctrl+↓ move apenas o foco sem alterar a seleção
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa, publicados em 02/12/2026:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está no lote 1 de «Escola Básica de Marrazes», que está selecionado
    Quando a Ana prime Ctrl+↓
    Então o foco está no lote 1 de «Pavilhão Desportivo»
    E só o lote 1 de «Escola Básica de Marrazes» continua selecionado

  Cenário: Espaço alterna o lote com o foco sem perder o resto da seleção
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa, publicados em 02/12/2026:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E só o lote 1 de «Escola Básica de Marrazes» está selecionado e o foco está no lote 1 de «Pavilhão Desportivo»
    Quando a Ana prime Espaço
    Então os lotes selecionados são os de «Escola Básica de Marrazes» e «Pavilhão Desportivo»

  Cenário: Ctrl+A seleciona todos os lotes listados quando o foco está na tabela
    Dado que o Prumod tem 7 concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está na tabela de lotes
    Quando a Ana prime Ctrl+A
    Então todos os 7 lotes estão selecionados

  Cenário: Escape limpa a seleção de lotes sem pedir confirmação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana prime Escape
    Então nenhum lote fica selecionado e não aparece nenhum pedido de confirmação

  Cenário: Recolher um grupo retira os seus lotes da seleção
    Dado que o Prumod tem os lotes:
      | concurso                  | lote | distrito | concelho | freguesia                                 |
      | Requalificação do Moinho  | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho  | 2    | Leiria   | Pombal   | Todas                                     |
      | Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana selecionou o lote 1 de «Requalificação do Moinho» e o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana recolhe o grupo «Requalificação do Moinho»
    Então só o lote 1 de «Escola Básica de Marrazes» continua selecionado

  Cenário: Ctrl+A só seleciona lotes visíveis e deixa de fora os de grupos recolhidos
    Dado que o Prumod tem os lotes:
      | concurso                  | lote | distrito | concelho | freguesia                                 |
      | Requalificação do Moinho  | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho  | 2    | Leiria   | Pombal   | Todas                                     |
      | Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana recolheu o grupo «Requalificação do Moinho»
    E o foco está na tabela de lotes
    Quando a Ana prime Ctrl+A
    Então só o lote 1 de «Escola Básica de Marrazes» está selecionado

  Cenário: Shift+clique só seleciona lotes visíveis e deixa de fora os de grupos recolhidos
    Dado que o Prumod tem os lotes, publicados em 02/12/2026:
      | concurso                  | lote | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | 2    | Leiria   | Pombal   | Todas                                     |
      | Requalificação do Moinho  | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana recolheu o grupo «Pavilhão Desportivo»
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana faz Shift+clique no lote 1 de «Requalificação do Moinho»
    Então os lotes selecionados são apenas os de «Escola Básica de Marrazes» e «Requalificação do Moinho»

  Cenário: A barra de seleção mostra-se quando há lotes selecionados e ativa «Abrir» só com 1 lote
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    E a Ana viu a barra de seleção com «Abrir» ativo
    Quando a Ana faz Ctrl+clique no lote 1 de «Pavilhão Desportivo»
    Então a Ana vê a barra de seleção com «Abrir» desativado, «Comparar» ativo e «Limpar seleção» ativo
    E a Ana vê «Comentar» ativo na barra de seleção

  Cenário: Abrir um lote pela barra de seleção abre a consulta e esvazia a seleção
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana clica em «Abrir» na barra de seleção
    Então a consulta mostra o concurso «Escola Básica de Marrazes»
    E a seleção de lotes fica vazia e a barra de seleção desaparece

  Cenário: Limpar a seleção pela barra esvazia os lotes selecionados sem pedir confirmação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana clica em «Limpar seleção» na barra de seleção
    Então nenhum lote fica selecionado, a barra desaparece e não aparece nenhum pedido de confirmação

  Cenário: Premir Enter com 1 lote selecionado abre o concurso e esvazia a seleção
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana prime Enter
    Então a consulta mostra o concurso «Escola Básica de Marrazes»
    E a seleção de lotes fica vazia

  Cenário: Filtrar a tabela retira da seleção os lotes que deixam de estar listados
    Dado que o Prumod tem os concursos:
      | concurso                  | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Requalificação do Moinho  | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana selecionou os lotes de «Escola Básica de Marrazes» e «Requalificação do Moinho»
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 5 km  |
    Então só o lote 1 de «Escola Básica de Marrazes» continua selecionado

  Cenário: Recarregar a página esvazia a seleção de lotes e mantém os filtros e a ordem
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana ordenou a descoberta por prazo de entrega
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    Quando a Ana recarrega a página
    E a Ana expande o grupo «Escola Básica de Marrazes»
    Então nenhum lote está selecionado
    E a Ana vê a descoberta ordenada por prazo de entrega

  Cenário: Selecionar lotes não altera a seleção de locais
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana marcou o concelho de Leiria na seleção de locais
    Quando a Ana clica no lote 1 de «Escola Básica de Marrazes»
    Então o lote 1 de «Escola Básica de Marrazes» está selecionado
    E o concelho de Leiria continua selecionado na seleção de locais

  Cenário: Os atalhos de seleção não interferem com a escrita em campos de texto
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está no campo de pedido ao assistente com o texto «obras em Leiria»
    Quando a Ana prime Ctrl+A no campo de pedido ao assistente
    Então nenhum lote fica selecionado na tabela
    E o texto «obras em Leiria» fica selecionado no campo de pedido ao assistente
