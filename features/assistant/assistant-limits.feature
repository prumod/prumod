# language: pt
Funcionalidade: Limites do assistente e indisponibilidade sem parar a página
  Como [utilizador](../../ROLES.md#utilizador)
  Quero saber quando o assistente não pode responder ou atingiu um limite, e continuar a usar a página
  Para perceber o que ficou por fazer sem perder a tabela de concursos, os filtros ou a seleção

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  # OPEN: Os exemplos de limite mensal de gastos e limite diário de utilização precisam de respostas reais gravadas dos fornecedores (acesso a produção / conta Cloudflare; spike 268-8 e 268-9) antes de vincular os passos (ver decisions.md #268-2).
  @backend
  Esquema do Cenário: Quando o modelo não responde, o assistente diz o motivo e a conversa não guarda o pedido
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» publicado em 02/12/2026
    E que o modelo do assistente responde com «<motivo do modelo>»
    Quando a Ana pergunta ao assistente «o que há hoje até 30 km?»
    Então a resposta do assistente é «<resposta>»
    E a conversa da Ana continua vazia

    Exemplos:
      | motivo do modelo                               | resposta                                                                                      |
      # OPEN: estas duas linhas ficam fora dos cenários vinculados até haver as respostas reais gravadas (decisions.md #268-2).
      # | limite mensal de gastos com o modelo esgotado  | O assistente não está disponível até 1 de janeiro. O resto da página continua a funcionar.   |
      # | limite diário de utilização do modelo esgotado | O assistente não está disponível até amanhã. O resto da página continua a funcionar.          |
      | erro do modelo que não se reconhece            | O assistente não está disponível agora.                                                       |

  @backend
  Cenário: Uma falha antes de qualquer ação repete o pedido ao modelo uma vez e depois diz que não está disponível
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o modelo do assistente responde «sobrecarregado» a todos os pedidos
    Quando a Ana pergunta ao assistente «o que há hoje até 30 km?»
    Então o modelo do assistente recebeu 2 pedidos
    E a resposta do assistente é «O assistente não está disponível agora.»
    E a conversa da Ana continua vazia

  @backend
  Cenário: Ao chegar ao limite de 10 ações, a resposta diz o que foi feito e o que ficou por fazer
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» publicado em 02/12/2026
    E que o modelo do assistente tenta executar 11 pesquisas seguidas
    Quando a Ana pergunta ao assistente «pesquisa várias vezes»
    Então o 11.º passo fica recusado com o motivo «actionLimit»
    E a resposta do assistente diz que fez 10 pesquisas
    E a resposta do assistente diz que a 11.ª pesquisa ficou por fazer

  @backend
  Cenário: O limite diário conta só os pedidos de cada pessoa
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o limite diário de pedidos ao assistente é de 20
    E que a Ana já fez 20 pedidos ao assistente hoje
    Quando o Bruno pergunta ao assistente «o que há hoje até 30 km?»
    Então o pedido do Bruno é aceite e o modelo do assistente é chamado para ele

  @backend
  Cenário: O limite diário recomeça à meia-noite de Lisboa
    Dado que o limite diário de pedidos ao assistente é de 20
    E que a Ana fez 20 pedidos ao assistente em 02/12/2026
    E que são 00:05 de 03/12/2026, hora de Lisboa
    Quando a Ana pergunta ao assistente «o que há hoje até 30 km?»
    Então o pedido da Ana é aceite e o modelo do assistente é chamado para ela

  @backend
  Cenário: No verão, o limite diário recomeça à meia-noite de Lisboa, quando em UTC ainda é o dia anterior
    Dado que o limite diário de pedidos ao assistente é de 20
    E que a Ana fez 20 pedidos ao assistente em 14/07/2026
    E que são 00:05 de 15/07/2026, hora de Lisboa, e 23:05 de 14/07/2026 em UTC
    Quando a Ana pergunta ao assistente «o que há hoje até 30 km?»
    Então o pedido da Ana é aceite e o modelo do assistente é chamado para ela

  # OPEN: Os exemplos de limite mensal de gastos e limite diário de utilização precisam de respostas reais gravadas dos fornecedores antes de vincular os passos (ver decisions.md #268-2).
  Esquema do Cenário: Com o assistente indisponível, o painel mostra o motivo e a tabela continua a filtrar
    Dado que o Prumod tem os lotes:
      | concurso                    | lote | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que o modelo do assistente responde com «<motivo do modelo>»
    Quando a Ana pergunta ao assistente «o que há hoje até 30 km?»
    Então a Ana vê no painel do assistente «<resposta>»
    Quando a Ana filtra os lotes por:
      | filtro    | valor |
      | distância | 5 km  |
    Então a tabela lista só o concurso «Escola Básica de Marrazes»

    Exemplos:
      | motivo do modelo                               | resposta                                                                                      |
      # OPEN: estas duas linhas ficam fora dos cenários vinculados até haver as respostas reais gravadas (decisions.md #268-2).
      # | limite mensal de gastos com o modelo esgotado  | O assistente não está disponível até 1 de janeiro. O resto da página continua a funcionar.   |
      # | limite diário de utilização do modelo esgotado | O assistente não está disponível até amanhã. O resto da página continua a funcionar.          |
      | erro do modelo que não se reconhece            | O assistente não está disponível agora.                                                       |

  Cenário: A página de privacidade diz qual o fornecedor do modelo que recebe as mensagens do assistente, e no ambiente de teste não há nenhum
    Quando a Ana abre a página de privacidade
    Então a página de privacidade diz que o assistente não envia as mensagens a nenhum fornecedor externo
