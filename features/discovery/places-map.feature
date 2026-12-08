# language: pt
Funcionalidade: Selecionar locais num mapa no filtro de locais
  Como [utilizador](../../ROLES.md#utilizador)
  Quero ver a empresa, o raio de pesquisa e os lotes de cada concelho num mapa da CAOP e selecionar locais no mapa em sintonia com a árvore
  Para filtrar concursos pela zona geográfica que conheço

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Os dados dos locais para o mapa trazem cada concelho da árvore com a sua contagem e indicam quando o ponto do concelho fica fora do raio
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho        | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria          | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal          | Todas                                     |
      | Escola de Marinha das Ondas                 | 1    | Coimbra  | Figueira da Foz | Marinha das Ondas                         |
      | Reabilitação de caminhos agrícolas          | 1    | Coimbra  | Todos           | Todas                                     |
      | Manutenção de edifícios do Estado           | 1    | Todos    | Todos           | Todas                                     |
    E que o Prumod tem o lote 1 do concurso «Obra em vários locais» com o local «Vários locais»
    Quando a Ana abre a descoberta
    Então os concelhos da árvore para o mapa incluem:
      | concelho        | lotes | ponto dentro do raio |
      | Leiria          | 1     | sim                  |
      | Pombal          | 1     | sim                  |
      | Figueira da Foz | 1     | não                  |
    E nenhum marcador de concelho inclui os lotes de «Todo o distrito», «Todo o país» nem «Vários locais»

  @backend
  Cenário: As contagens dos concelhos para o mapa respeitam os outros filtros e ignoram o filtro de local
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    Quando a Ana filtra os lotes por:
      | filtro | valor              |
      | locais | concelho de Leiria |
    Então os concelhos da árvore para o mapa incluem:
      | concelho | lotes |
      | Leiria   | 1     |
      | Pombal   | 1     |

  Cenário: O mapa mostra a empresa, o raio, os limites da CAOP, marcadores dimensionados por concelho e a atribuição DGT
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo                         | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
      | Reabilitação de caminhos agrícolas          | 1    | Coimbra  | Todos    | Todas                                     |
      | Manutenção de edifícios do Estado           | 1    | Todos    | Todos    | Todas                                     |
    E que o Prumod tem o lote 1 do concurso «Obra em vários locais» com o local «Vários locais»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre o filtro de locais
    Então a Ana vê no mapa a marca da empresa em Leiria e o círculo do raio de 50 km
    E a Ana vê no mapa os limites dos concelhos e distritos da CAOP e a atribuição «© DGT, CAOP2025 (CC BY 4.0)»
    E a Ana vê o marcador do concelho de Leiria com 2 lotes maior do que o marcador do concelho de Pombal com 1 lote
    E a Ana não vê marcador no mapa para «Todo o distrito», «Todo o país» nem «Vários locais»

  Cenário: Um concelho da árvore cujo ponto fica fora do raio aparece no mapa com o aviso «ponto do concelho fora do raio; 12 freguesias dentro»
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho        | freguesia         |
      | Escola de Marinha das Ondas | 1    | Coimbra  | Figueira da Foz | Marinha das Ondas |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre o filtro de locais
    Então a Ana vê o marcador do concelho de Figueira da Foz no mapa com 1 lote, fora do círculo do raio
    E a Ana vê na identificação do marcador de Figueira da Foz «ponto do concelho fora do raio; 12 freguesias dentro»

  Cenário: Um concelho da árvore sem lotes nos filtros atuais mantém um marcador tracejado com 0 no mapa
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
    Então a Ana vê no mapa um marcador tracejado com 0 para o concelho de Pombal

  Cenário: O mapa permite ampliar a vista
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    Quando a Ana amplia o mapa com «+»
    Então a Ana vê a vista do mapa mais ampliada do que ao abrir

  Cenário: O mapa permite deslocar a vista
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    E a Ana ampliou o mapa com «+»
    Quando a Ana arrasta o mapa
    Então a Ana vê a vista do mapa deslocada em relação à posição anterior

  Cenário: Largar o botão do rato fora do mapa termina o arrastar
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    E a Ana ampliou o mapa com «+»
    E a Ana arrastou o mapa e largou o botão do rato fora dele
    Quando a Ana move o rato sobre o mapa sem premir nenhum botão
    Então a Ana vê a vista do mapa na posição em que largou o botão

  Cenário: Terminar um arrastar sobre um marcador não o seleciona
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    Quando a Ana arrasta o mapa a partir do marcador do concelho de Pombal e termina sobre o mesmo marcador
    Então a Ana vê a seleção de locais vazia no mapa e na árvore

  Cenário: Repor a vista do mapa recupera o enquadramento inicial do raio e dos marcadores
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    E a Ana ampliou e deslocou o mapa
    Quando a Ana repõe a vista do mapa com «Repor»
    Então a Ana vê a vista do mapa voltar ao enquadramento inicial do círculo e dos marcadores

  Cenário: Clicar num marcador do mapa seleciona esse concelho, em sintonia com a árvore de locais
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    Quando a Ana clica no marcador do concelho de Pombal no mapa
    Então a Ana vê marcado «concelho de Pombal»
    E a Ana vê o marcador do concelho de Pombal selecionado no mapa

  Cenário: Clicar noutro marcador junta esse concelho à seleção de locais
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    E a Ana clicou no marcador do concelho de Pombal no mapa
    Quando a Ana clica no marcador do concelho de Leiria no mapa
    Então a Ana vê marcado «concelho de Pombal»
    E a Ana vê marcado «concelho de Leiria»

  Cenário: Filtrar por locais selecionados no mapa aplica o filtro à tabela e esvazia a seleção
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    E a Ana clicou no marcador do concelho de Pombal no mapa
    Quando a Ana filtra a tabela por estes locais
    Então a Ana vê o concurso «Mercado Municipal de Pombal» com o lote 1
    Mas a Ana não vê o concurso «Requalificação da Escola Básica de Marrazes»
    E a Ana vê a seleção de locais vazia no mapa e na árvore

  Cenário: Recarregar a página esvazia a seleção de locais e repõe a vista do mapa
    Dado que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu o filtro de locais
    E a Ana clicou no marcador do concelho de Pombal no mapa
    E a Ana ampliou o mapa com «+»
    Quando a Ana recarrega a página
    Então a Ana vê, ao abrir o filtro de locais, a seleção de locais vazia
    E a Ana vê a vista do mapa no enquadramento inicial do círculo e dos marcadores
