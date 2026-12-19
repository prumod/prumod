# language: pt
Funcionalidade: O assistente muda o que é mostrado na tabela
  Como [utilizador](../../ROLES.md#utilizador)
  Quero que o assistente filtre, ordene, abra concursos e abra ecrãs com os mesmos filtros, a mesma ordem e a mesma seleção que eu uso na tabela
  Para ver o resultado do meu pedido na tabela de concursos, sem uma lista própria do assistente

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: O assistente filtra a tabela pelo mesmo filtro de distância que a pessoa usa
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    Quando a Ana pede ao assistente «mostra só os concursos até 10 km»
    Então o passo «setFilters» tem o tipo «view» e termina com o resultado «applied»
    E a vista devolvida filtra por distância até 10 km
    E a tabela da vista devolvida lista só o concurso «Escola Básica de Marrazes»
    E a resposta do assistente diz que a tabela mostra 1 concurso (1 lote)

  @backend
  Cenário: O assistente limita ao raio da empresa o filtro de distância que o pedido ultrapassa
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando a Ana pede ao assistente «mostra só as obras até 80 km»
    Então o passo «setFilters» termina com o resultado «limited»
    E a vista devolvida não filtra por distância
    E a resposta do assistente diz que o raio da empresa é 50 km

  @backend
  Cenário: O assistente filtra por valor, entidade adjudicante e categoria como a pessoa
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
      | 3.1          | 3      |
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                          | entidade adjudicante | categoria do CPV                  | valor anunciado |
      | Escola Básica de Marrazes         | Município de Leiria  | Edifícios e património construído | 412 000 €       |
      | Requalificação do Moinho          | Município de Leiria  | Obras hidráulicas                 | 150 000 €       |
      | Pavilhão Desportivo               | Município de Pombal  | Edifícios e património construído | 210 000 €       |
      | Requalificação do Largo da Igreja | Município de Leiria  | Edifícios e património construído | 210 000 €       |
    Quando o assistente filtra a tabela por «setFilters» com o valor entre 100 000 € e 300 000 €, a entidade adjudicante «Município de Leiria» e a categoria «1.ª Edifícios e património construído»
    Então o passo «setFilters» termina com o resultado «applied»
    E a vista devolvida filtra por valor entre 100 000 € e 300 000 €, pela entidade adjudicante «Município de Leiria» e pela categoria «1.ª Edifícios e património construído»
    E a tabela da vista devolvida lista só o concurso «Requalificação do Largo da Igreja»

  @backend
  Cenário: O assistente limpa os filtros e mantém a ordem
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a vista atual filtra por distância até 10 km
    E que a vista atual está ordenada por prazo de entrega
    Quando a Ana pede ao assistente «limpa os filtros»
    Então o passo «clearFilters» termina com o resultado «applied»
    E a vista devolvida não filtra por distância
    E a vista devolvida filtra por estado «Aberto»
    E a vista devolvida está ordenada por prazo de entrega

  @backend
  Cenário: O assistente filtra por locais e esvazia a seleção de locais
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a seleção de locais atual tem «concelho de Pombal»
    Quando o assistente filtra a tabela por locais através de «filterByPlaces» com «concelho de Pombal»
    Então o passo «filterByPlaces» termina com o resultado «applied»
    E a vista devolvida filtra pelo local «concelho de Pombal»
    E a tabela da vista devolvida lista só o concurso «Mercado Municipal de Pombal»
    E a seleção de locais da vista devolvida fica vazia

  @backend
  Cenário: O assistente ordena a tabela pelo prazo de entrega
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | prazo de entrega |
      | Pavilhão Desportivo         | 05/11/2026 17:00 |
      | Requalificação do Moinho    | 24/10/2026 12:00 |
      | Mercado Municipal de Pombal | não indicado     |
    Quando a Ana pede ao assistente «ordena por prazo de entrega»
    Então o passo «setSort» termina com o resultado «applied»
    E a vista devolvida está ordenada por prazo de entrega
    E a tabela da vista devolvida lista os concursos por esta ordem:
      | concurso                    |
      | Requalificação do Moinho    |
      | Pavilhão Desportivo         |
      | Mercado Municipal de Pombal |

  @backend
  Cenário: O assistente mantém a seleção da pessoa ao mudar a ordem
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Requalificação do Moinho  |
    E que a seleção de lotes atual tem «Escola Básica de Marrazes»
    Quando a Ana pede ao assistente «ordena por prazo de entrega»
    Então a seleção de lotes da vista devolvida tem «Escola Básica de Marrazes»

  @backend
  Cenário: Os prazos mais urgentes filtram por «Aberto», ordenam a tabela por prazo de entrega e selecionam os lotes dos primeiros concursos
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | prazo de entrega |
      | Requalificação do Moinho                    | 24/10/2026 12:00 |
      | Requalificação da Escola Básica de Marrazes | 28/10/2026 17:00 |
      | Pavilhão Desportivo                         | 05/11/2026 17:00 |
      | Mercado Municipal de Pombal                 | não indicado     |
    Quando a Ana pede ao assistente «os 2 prazos mais urgentes»
    Então a vista devolvida filtra por estado «Aberto»
    E a vista devolvida está ordenada por prazo de entrega
    E a seleção de lotes da vista devolvida tem «Requalificação do Moinho» e «Requalificação da Escola Básica de Marrazes»

  @backend
  Cenário: Os prazos mais urgentes ignoram os filtros que a pessoa tinha, para que a tabela liste os lotes selecionados
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                                    | distrito | concelho | freguesia                                 | prazo de entrega |
      | Requalificação do Moinho                    | Leiria   | Pombal   | Todas                                     | 24/10/2026 12:00 |
      | Requalificação da Escola Básica de Marrazes | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa | 28/10/2026 17:00 |
    E que a vista atual filtra por distância até 10 km
    Quando a Ana pede ao assistente «os 2 prazos mais urgentes»
    Então a vista devolvida não filtra por distância
    E a seleção de lotes da vista devolvida tem «Requalificação do Moinho» e «Requalificação da Escola Básica de Marrazes»

  @backend
  Cenário: O assistente abre o concurso que o nome identifica
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando a Ana pede ao assistente «abre o mercado de Pombal»
    Então o assistente executa o passo «findConcurso» e depois o passo «openConcurso» com o resultado «applied»
    E a vista devolvida tem aberto o concurso «Mercado Municipal de Pombal»

  @backend
  Cenário: Quando o nome corresponde a vários concursos, o assistente não abre nenhum
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                                   | distrito | concelho | freguesia |
      | Remodelação do Mercado Municipal de Pombal | Leiria   | Pombal   | Todas     |
      | Cobertura do Mercado de Pombal             | Leiria   | Pombal   | Todas     |
    Quando a Ana pede ao assistente «abre o mercado de Pombal»
    Então o assistente não executa nenhum passo «openConcurso»
    E a vista devolvida não tem nenhum concurso aberto

  @backend
  Cenário: O assistente abre um concurso que a vista atual não lista, e a tabela não muda
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a vista atual filtra por distância até 10 km
    Quando a Ana pede ao assistente «abre o mercado de Pombal»
    Então o passo «findConcurso» devolve o candidato «Mercado Municipal de Pombal» indicando que não está listado
    E a vista devolvida tem aberto o concurso «Mercado Municipal de Pombal»
    E a tabela da vista devolvida lista só o concurso «Escola Básica de Marrazes»

  @backend
  Cenário: O assistente não abre um concurso fora do raio
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Biblioteca Municipal de Coimbra», da entidade «Município de Coimbra», com o lote 1 a 62 km da empresa e valor anunciado 950 000 €
    Quando o assistente abre o concurso «Biblioteca Municipal de Coimbra» através de «openConcurso»
    Então o passo «openConcurso» é recusado com o motivo «outsideRadius»
    E a vista devolvida não tem nenhum concurso aberto

  @backend
  Cenário: O assistente fecha o concurso em consulta
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    E que a vista atual tem aberto o concurso «Mercado Municipal de Pombal»
    Quando a Ana pede ao assistente «fecha o concurso»
    Então o passo «closeConcurso» termina com o resultado «applied»
    E a vista devolvida não tem nenhum concurso aberto

  @backend
  Cenário: O assistente abre o ecrã da empresa
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    Quando a Ana pede ao assistente «mostra o perfil da empresa»
    Então o passo «openScreen» termina com o resultado «applied»
    E a resposta do assistente devolve o ecrã «empresa»

  @backend
  Cenário: O assistente compara dois lotes e a comparação fica na vista devolvida
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    Quando a Ana pede ao assistente «compara a Escola e o Pavilhão»
    Então o passo «compareLotes» termina com o resultado «applied»
    E a vista devolvida tem aberta a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Pavilhão Desportivo»

  @backend
  Cenário: A procura de um concurso diz se está listado na vista atual
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a vista atual filtra por distância até 10 km
    Quando o assistente procura o concurso pelo nome «Mercado Municipal de Pombal» através de «findConcurso»
    Então o resultado devolve o candidato «Mercado Municipal de Pombal» indicando que não está listado

  Cenário: Um pedido que filtra mostra o resultado na tabela e os passos no painel
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana envia ao assistente o pedido «mostra só os concursos até 10 km»
    Então a Ana vê no painel do assistente o passo «Filtrar lotes»
    E a tabela lista só o concurso «Escola Básica de Marrazes»
    E a Ana vê o filtro de distância em 10 km

  Cenário: Voltar atrás no navegador desfaz a abertura de um concurso pedida ao assistente e mantém a conversa
    Dado que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «abre o mercado de Pombal» e a consulta mostra o concurso «Mercado Municipal de Pombal»
    Quando a Ana volta atrás no navegador
    Então a consulta não está aberta
    E a Ana vê no painel do assistente o seu pedido «abre o mercado de Pombal»

  Cenário: A Ana mudou o que é mostrado enquanto o assistente trabalhava, e a tabela mantém a sua ordem
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana enviou ao assistente o pedido «mostra só os concursos até 30 km» e o servidor ainda não respondeu
    Quando a Ana ordena a descoberta por prazo de entrega antes de o servidor responder ao pedido
    Então a Ana vê a descoberta ordenada por prazo de entrega
    E a Ana vê «Mostrar o resultado do assistente»
    E a Ana vê o filtro de distância em 50 km

  Cenário: «Mostrar o resultado do assistente» aplica o filtro do assistente com a ordem de antes
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana mudou a ordem da descoberta para prazo de entrega enquanto o assistente trabalhava no pedido «mostra só os concursos até 30 km»
    Quando a Ana clica em «Mostrar o resultado do assistente»
    Então a Ana vê o filtro de distância em 30 km
    E a Ana vê a descoberta ordenada por data de publicação
    E a Ana não vê «Mostrar o resultado do assistente»

  Cenário: O assistente abre o ecrã da empresa e voltar atrás regressa à descoberta
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «mostra o perfil da empresa» e vê o ecrã do perfil da empresa
    Quando a Ana volta atrás no navegador
    Então a Ana vê a descoberta

  Cenário: Os lotes que o assistente seleciona ficam selecionados quando o mesmo pedido muda os filtros que os escondiam
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana filtrou os lotes por:
      | filtro    | valor |
      | distância | 10 km |
    Quando a Ana envia ao assistente o pedido «os 2 prazos mais urgentes»
    Então a tabela continua a listar «Escola Básica de Marrazes» e «Mercado Municipal de Pombal»
    E os lotes selecionados são o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Mercado Municipal de Pombal»

  Cenário: Os lotes que o assistente seleciona num grupo recolhido abrem o grupo e ficam selecionados
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Escola Básica de Marrazes   | 2    | Leiria   | Pombal   | Todas                                     |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana recolheu o grupo «Escola Básica de Marrazes»
    Quando a Ana envia ao assistente o pedido «os 2 prazos mais urgentes»
    Então todos os 3 lotes estão selecionados

  Cenário: A seleção que a Ana faz enquanto o servidor lê a lista do assistente não é substituída pela do assistente
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o servidor retém a leitura da lista ordenada por prazo de entrega
    Quando a Ana envia ao assistente o pedido «os 2 prazos mais urgentes» e espera pela resposta
    E a Ana clica no lote 1 de «Mercado Municipal de Pombal»
    E o servidor responde à leitura da lista
    Então só o lote 1 de «Mercado Municipal de Pombal» continua selecionado

  Cenário: Os locais que a Ana marca enquanto o servidor lê a lista do assistente continuam marcados
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o servidor retém a leitura da lista ordenada por prazo de entrega
    Quando a Ana envia ao assistente o pedido «os 2 prazos mais urgentes» e espera pela resposta
    E a Ana abre o filtro de locais
    E a Ana marca o concelho de Pombal na árvore de locais
    E o servidor responde à leitura da lista
    Então a Ana vê marcado «Todo o concelho de Pombal»
    E nenhum lote fica selecionado

  Cenário: Os lotes do assistente não são selecionados quando a Ana mudou a ordem enquanto o servidor lê a lista
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o servidor retém a leitura da lista ordenada por prazo de entrega
    Quando a Ana envia ao assistente o pedido «os 2 prazos mais urgentes» e espera pela resposta
    E a Ana ordena a descoberta por data de publicação
    E o servidor responde à leitura da lista
    Então nenhum lote fica selecionado

  Cenário: Uma leitura da lista que falha depois do pedido ao assistente não deixa nenhum erro por tratar
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E o servidor falha a leitura da lista ordenada por prazo de entrega
    Quando a Ana envia ao assistente o pedido «os 2 prazos mais urgentes»
    Então a Ana vê a mensagem «Não foi possível carregar os lotes.»
    E a página não regista nenhum erro por tratar

  Cenário: Um pedido que não muda o que é mostrado não oferece «Mostrar o resultado do assistente»
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana enviou ao assistente o pedido «o que há hoje até 30 km?» e o servidor ainda não respondeu
    Quando a Ana ordena a descoberta por prazo de entrega antes de o servidor responder ao pedido
    Então a Ana vê a descoberta ordenada por prazo de entrega
    E a Ana não vê «Mostrar o resultado do assistente»

  Cenário: Voltar atrás depois de «Mostrar o resultado do assistente» fecha a consulta que o assistente abriu
    Dado que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana mudou a ordem da descoberta para prazo de entrega enquanto o assistente trabalhava no pedido «abre o mercado de Pombal»
    Quando a Ana clica em «Mostrar o resultado do assistente»
    E a Ana volta atrás no navegador
    Então a consulta não está aberta
    E a Ana vê a descoberta

  Cenário: O assistente não leva a Ana de volta à tabela se ela saiu para o perfil da empresa enquanto ele trabalhava
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana enviou ao assistente o pedido «mostra só os concursos até 10 km» e o servidor ainda não respondeu
    Quando a Ana vai para o perfil da empresa antes de o servidor responder ao pedido
    E o servidor responde ao pedido da Ana
    Então a Ana continua no perfil da empresa, sem filtros no endereço

  Cenário: Os filtros e a ordem que o assistente aplica substituem a entrada do histórico, e Voltar atrás não os desfaz
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana anotou quantas entradas tem o histórico do navegador
    Quando a Ana envia ao assistente o pedido «ordena por prazo de entrega» e espera pela resposta
    E a Ana envia ao assistente o pedido «mostra só os concursos até 30 km» e espera pela resposta
    Então a Ana vê a descoberta ordenada por prazo de entrega
    E a Ana vê o filtro de distância em 30 km
    E o histórico do navegador da Ana tem as mesmas entradas de antes

  Cenário: Voltar atrás fecha a comparação que o assistente abriu e mantém os filtros
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «mostra só os concursos até 30 km» e o filtro de distância mostra 30 km
    E a Ana enviou ao assistente o pedido «compara a Escola e o Pavilhão» e a comparação mostra os 2 lotes
    Quando a Ana volta atrás no navegador
    Então a comparação fecha-se
    E a Ana vê o filtro de distância em 30 km

  Cenário: Voltar atrás depois de o assistente filtrar e abrir um concurso fecha só o concurso
    Dado que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «mostra só os concursos até 10 km» e o filtro de distância mostra 10 km
    E a Ana enviou ao assistente o pedido «abre o mercado de Pombal» e a consulta mostra o concurso «Mercado Municipal de Pombal»
    Quando a Ana volta atrás no navegador
    Então a consulta não está aberta
    E a Ana vê o filtro de distância em 10 km
