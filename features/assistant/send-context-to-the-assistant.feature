# language: pt
Funcionalidade: Enviar comentários e citações ao assistente
  Como [utilizador](../../ROLES.md#utilizador)
  Quero decidir que comentários e citações o assistente lê, e ver na conversa o que ele recebeu
  Para controlar o contexto que o assistente usa, sem que os lotes apenas selecionados lhe cheguem

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Um pedido leva os comentários e as citações por enviar, e não os lotes apenas selecionados
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    |
      | Escola Básica de Marrazes   |
      | Pavilhão Desportivo         |
      | Requalificação do Moinho    |
    E que a Ana tem o comentário «Estas interessam, mas a equipa está ocupada até dezembro» sobre o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo»
    E que a Ana tem a citação «Município de Leiria» do campo «entidade adjudicante» de «Escola Básica de Marrazes» por enviar
    E que a seleção de lotes atual tem o lote 1 de «Requalificação do Moinho»
    E que a seleção de locais atual tem o concelho de Leiria
    Quando a Ana pergunta ao assistente «resume o que comentei»
    Então o modelo do assistente recebe o comentário «Estas interessam, mas a equipa está ocupada até dezembro» no bloco de contexto enviado
    E o modelo do assistente recebe a citação «Município de Leiria» no bloco de contexto enviado
    Mas o modelo do assistente não recebe a seleção de lotes nem a de locais em nenhuma mensagem da sua entrada

  @backend
  Cenário: Um comentário ou uma citação enviados com um pedido só entram nesse turno
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana enviou o comentário «Estas interessam, mas a equipa está ocupada até dezembro» e a citação «Município de Leiria» do campo «entidade adjudicante» de «Escola Básica de Marrazes» com o pedido «o que há hoje até 30 km?»
    Quando a Ana pergunta ao assistente «e os de Leiria?»
    Então o modelo do assistente não recebe o comentário «Estas interessam, mas a equipa está ocupada até dezembro» nem a citação «Município de Leiria» no bloco de contexto enviado do segundo pedido
    E o comentário e a citação continuam ligados à primeira mensagem

  @backend
  Cenário: Um comentário guardado durante um pedido fica por enviar e fica fora da entrada do modelo
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana começou o pedido «o que há hoje até 30 km?»
    Quando a Ana guarda, enquanto o assistente responde, o comentário «Não é para já» sobre o lote 1 de «Escola Básica de Marrazes»
    Então o modelo do assistente não recebe o comentário «Não é para já»
    E o comentário «Não é para já» continua por enviar

  @backend
  Cenário: O assistente deixa um comentário sobre um lote, que fica por enviar com o autor «Assistente»
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o modelo do assistente pede a ação «comment» sobre o lote 1 de «Escola Básica de Marrazes» com o texto «Vale a pena ver o prazo de execução»
    Quando a Ana pergunta ao assistente «deixa um comentário sobre a Escola»
    Então o passo «comment» termina com o resultado «applied»
    E a Ana tem 1 comentário por enviar com o autor «Assistente»

  @backend
  Cenário: O assistente cita um excerto de um concurso, que fica por enviar com o autor «Assistente»
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o modelo do assistente pede a ação «cite» do excerto «Município de Leiria» do campo «entidade adjudicante» de «Escola Básica de Marrazes»
    Quando a Ana pergunta ao assistente «cita a entidade da Escola»
    Então o passo «cite» termina com o resultado «applied»
    E a Ana tem 1 citação por enviar com o autor «Assistente» e o excerto «Município de Leiria»

  @backend
  Cenário: O assistente deixa um comentário sem texto sobre um lote, que aparece como citação sem contar nem seguir ao Enviar
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o modelo do assistente pede a ação «comment» sobre o lote 1 de «Escola Básica de Marrazes» sem texto
    Quando a Ana pergunta ao assistente «deixa uma citação sobre a Escola»
    Então o passo «comment» termina com o resultado «applied»
    E o contexto por enviar tem o título «Contexto (0) · só segue ao Enviar»
    E o contexto por enviar mostra a citação «Citação · lotes» com o autor «Assistente»

  @backend
  Cenário: Editar um comentário escrito pelo assistente passa a mostrar a pessoa como autora
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o comentário por enviar «Vale a pena ver o prazo de execução» escrito pelo assistente sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana edita o comentário para «Ver o prazo de execução com a direção de obra»
    Então o comentário tem o texto «Ver o prazo de execução com a direção de obra» e o autor deixa de ser «Assistente»

  @backend
  Cenário: Um pedido com contexto acima do limite do turno é recusado antes de chamar o modelo
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem 14 comentários por enviar, com 2 000 caracteres cada, sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana pergunta ao assistente «resume tudo»
    Então o pedido ao assistente é recusado com a mensagem «O contexto é demasiado grande: retire comentários ou citações.»
    E o modelo do assistente não é chamado
    E a conversa da Ana continua vazia
    E os 14 comentários continuam por enviar

  @backend
  Cenário: Um lote que saiu do raio chega ao modelo só com o título do concurso, a distância e o raio
    Dado que o Prumod tem o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas
    E que a Ana comentou o lote 1 de «Requalificação do Moinho» com o texto «Ver com a equipa»
    E que a empresa passou a ter o raio de pesquisa de 10 km
    Quando a Ana pergunta ao assistente «resume o meu comentário»
    Então o modelo do assistente recebe, para o lote 1 de «Requalificação do Moinho», só o título do concurso, a distância de 23 km e o raio de 10 km

  Cenário: O pedido leva o contexto preparado e o contexto por enviar fica vazio
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem 2 comentários e 1 citação por enviar
    Quando a Ana envia ao assistente o pedido «o que há hoje até 30 km?»
    Então a Ana vê no painel do assistente o pedido com os 2 comentários e a citação
    E o contexto por enviar fica vazio

  Cenário: A caixa «Enviar ao assistente» vem desmarcada, e marcada com «Guardar» envia só esse comentário
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem o comentário «Estas interessam, mas a equipa está ocupada até dezembro» por enviar sobre o lote 1 de «Escola Básica de Marrazes»
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes» e fez Ctrl+clique no lote 1 de «Pavilhão Desportivo»
    Quando a Ana clica em «Comentar» na barra de seleção
    Então a caixa do comentário tem «Enviar ao assistente» desmarcada
    Quando a Ana escreve «compara estes dois», marca «Enviar ao assistente» e clica em «Guardar»
    Então a conversa mostra a mensagem «Comentário sobre “Escola Básica de Marrazes, Pavilhão Desportivo”» com o texto «compara estes dois»
    E o comentário «Estas interessam, mas a equipa está ocupada até dezembro» continua por enviar

  Cenário: Clicar na mensagem de um comentário enviado abre esse comentário sem mudar a seleção
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    |
      | Escola Básica de Marrazes   |
      | Pavilhão Desportivo         |
      | Requalificação do Moinho    |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana enviou o comentário «compara estes dois» sobre o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo»
    E a Ana expandiu todos os grupos
    E a seleção de lotes atual tem o lote 1 de «Requalificação do Moinho»
    Quando a Ana clica na mensagem «Comentário sobre “Escola Básica de Marrazes, Pavilhão Desportivo”»
    Então a página mostra o comentário «compara estes dois» com os lotes «Escola Básica de Marrazes» e «Pavilhão Desportivo»
    E a seleção de lotes continua só com o lote 1 de «Requalificação do Moinho»

  Cenário: Um comentário já enviado ao assistente não se edita nem se apaga
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana enviou o comentário «compara estes dois» sobre o lote 1 de «Escola Básica de Marrazes»
    Então a mensagem do comentário enviado não oferece «Editar» nem «Apagar»
