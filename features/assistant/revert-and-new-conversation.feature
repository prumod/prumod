# language: pt
Funcionalidade: Reverter uma mensagem, começar uma «Nova conversa» e ver a conversa resumida
  Como [utilizador](../../ROLES.md#utilizador)
  Quero reverter uma mensagem que enviei, começar uma conversa nova e ver onde o assistente resumiu a conversa
  Para corrigir um pedido sem perder o contexto que ainda não enviei, e recomeçar sem arrastar a conversa anterior

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  # DEPENDE DE: #279 (envio de comentários e citações com um pedido)
  @backend
  Cenário: Reverter devolve ao contexto por enviar os comentários e as citações da mensagem, e apaga os que seguiram com mensagens seguintes
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 3 pedidos de ontem
    E que o pedido 2 «compara a Escola e o Pavilhão» foi enviado com o comentário «Estas interessam, mas a equipa está ocupada até dezembro» sobre a Escola e o Pavilhão e com a citação «Município de Leiria» da Escola
    E que o pedido 3 «e agora?» foi enviado com a citação «Prazo de execução: 90 dias»
    Quando a Ana reverte a conversa até ao pedido 2
    Então o comentário «Estas interessam, mas a equipa está ocupada até dezembro» e a citação «Município de Leiria» voltam ao contexto por enviar
    E o comentário continua a referir a Escola e o Pavilhão
    E a conversa da Ana tem 1 mensagem
    Mas a citação «Prazo de execução: 90 dias» é apagada

  @backend
  Cenário: Reverter apaga a mensagem escolhida com as respostas e as mensagens seguintes
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 4 pedidos de ontem, sendo o pedido 2 «compara a Escola e o Pavilhão»
    Quando a Ana reverte a conversa até ao pedido 2
    Então a conversa da Ana tem 1 mensagem
    E a conversa da Ana mantém a resposta do assistente ao pedido 1
    Mas a conversa da Ana não tem as respostas aos pedidos 2 a 4

  # DEPENDE DE: #279 (o assistente escreve comentários como itens do contexto)
  @backend
  Cenário: Reverter apaga o comentário que o assistente escreveu numa resposta apagada e mantém o que estava por enviar
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 2 pedidos de ontem
    E que o assistente escreveu na resposta ao pedido 2 o comentário «Prazos da Escola a confirmar» sobre a Escola
    E que a Ana tem por enviar o comentário «Estas interessam» sobre o Pavilhão Desportivo
    Quando a Ana reverte a conversa até ao pedido 2
    Então o comentário «Prazos da Escola a confirmar» é apagado
    E o comentário «Estas interessam» continua por enviar

  # DEPENDE DE: #279 (o assistente escreve comentários com written_in_message_id limpo ao editar)
  @backend
  Cenário: Reverter mantém o comentário do assistente que a Ana editou antes de reverter
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 2 pedidos de ontem
    E que o assistente escreveu na resposta ao pedido 2 o comentário «Prazos da Escola a confirmar» sobre a Escola
    E que a Ana editou esse comentário para «Confirmar prazos da Escola com a direção»
    Quando a Ana reverte a conversa até ao pedido 2
    Então o comentário «Confirmar prazos da Escola com a direção» continua por enviar
    E esse comentário deixou de ter «Assistente» como autor

  # DEPENDE DE: #280 (alterações de dados do assistente)
  @backend
  Cenário: Reverter não desfaz a alteração de dados feita numa resposta apagada
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 3 pedidos de ontem
    E que o assistente mudou o nome da empresa para «Empreitadas do Lis» na resposta ao pedido 2, depois de a Ana confirmar a alteração
    Quando a Ana reverte a conversa até ao pedido 2
    Então o nome da empresa continua «Empreitadas do Lis»
    E a conversa da Ana tem 1 mensagem

  # DEPENDE DE: #280 (alterações de dados do assistente com «Confirmar?»)
  @backend
  Cenário: Reverter uma mensagem com «Confirmar?» pendente apaga a alteração pendente sem alterar dados
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 2 pedidos de ontem
    E que a resposta ao pedido 2 deixou pendente a alteração do nome da empresa para «Empreitadas do Lis» à espera de «Confirmar?»
    Quando a Ana reverte a conversa até ao pedido 2
    Então o nome da empresa continua «Prumod de teste»
    E a conversa da Ana tem 1 mensagem
    E confirmar depois essa alteração pendente é recusado com o código 409

  Cenário: Cancelar a reversão deixa a conversa como estava
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «o que há hoje até 30 km?»
    E a Ana enviou ao assistente o pedido «compara a Escola e o Pavilhão»
    Quando a Ana carrega em «Reverter» no pedido «compara a Escola e o Pavilhão»
    Então a Ana vê «Tem a certeza?» com os botões «Cancelar» e «Reverter conversa»
    Quando a Ana carrega em «Cancelar»
    Então o painel do assistente mostra os pedidos «o que há hoje até 30 km?» e «compara a Escola e o Pavilhão»
    E o campo do pedido está vazio

  Cenário: Reverter conversa devolve o texto ao campo do pedido e apaga as mensagens seguintes
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «o que há hoje até 30 km?»
    E a Ana enviou ao assistente o pedido «compara a Escola e o Pavilhão»
    Quando a Ana carrega em «Reverter» no pedido «compara a Escola e o Pavilhão»
    E a Ana carrega em «Reverter conversa»
    Então o campo do pedido tem o texto «compara a Escola e o Pavilhão»
    E o painel do assistente mostra só o pedido «o que há hoje até 30 km?»
    Quando a Ana envia o pedido «compara só a Escola»
    Então o painel do assistente mostra o pedido «compara só a Escola» depois do pedido «o que há hoje até 30 km?»

  # DEPENDE DE: #279 (envio de um comentário com a opção «Enviar ao assistente»)
  Cenário: Reverter um comentário enviado com a opção devolve-o ao contexto por enviar e deixa o campo do pedido vazio
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana comentou a Escola e o Pavilhão com «Estas interessam, mas a equipa está ocupada até dezembro»
    E a Ana enviou esse comentário ao assistente com a opção «Enviar ao assistente» marcada
    Quando a Ana carrega em «Reverter» na mensagem «Comentário sobre “Escola Básica de Marrazes, Pavilhão Desportivo”»
    E a Ana carrega em «Reverter conversa»
    Então o comentário «Estas interessam, mas a equipa está ocupada até dezembro» está no contexto por enviar
    E o campo do pedido está vazio
    E o painel do assistente não mostra a mensagem «Comentário sobre “Escola Básica de Marrazes, Pavilhão Desportivo”»

  # DEPENDE DE: #273 (o assistente altera a vista da tabela)
  Cenário: Reverter não repõe o que a página mostrava depois de o assistente filtrar
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «mostra só os concursos até 30 km»
    Quando a Ana carrega em «Reverter» no pedido «mostra só os concursos até 30 km»
    E a Ana carrega em «Reverter conversa»
    Então a tabela continua filtrada até 30 km
    E o campo do pedido tem o texto «mostra só os concursos até 30 km»

  Cenário: Cancelar «Nova conversa» mantém a conversa
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «o que há hoje até 30 km?»
    Quando a Ana carrega em «Nova conversa»
    Então a Ana vê «Tem a certeza?» com os botões «Cancelar» e «Nova conversa»
    Quando a Ana carrega em «Cancelar»
    Então o painel do assistente mostra o pedido «o que há hoje até 30 km?»

  # DEPENDE DE: #277 (comentários por enviar)
  Cenário: Nova conversa apaga a conversa e mantém o contexto por enviar
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «o que há hoje até 30 km?»
    E a Ana comentou a Escola e o Pavilhão com «Estas interessam, mas a equipa está ocupada até dezembro»
    Quando a Ana carrega em «Nova conversa»
    E a Ana carrega em «Nova conversa» na confirmação
    Então o painel do assistente não mostra nenhum pedido
    E o painel do assistente volta a mostrar os pedidos sugeridos
    E o contexto por enviar mantém o comentário «Estas interessam, mas a equipa está ocupada até dezembro»
    E a Escola e o Pavilhão continuam com a marca de comentado

  Cenário: Enquanto o assistente responde, «Reverter» e «Nova conversa» ficam desativados
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «o que há hoje até 30 km?»
    Quando a Ana envia ao assistente o pedido «e agora?» enquanto o servidor ainda responde
    Então a Ana vê «a trabalhar…» no painel do assistente com «Reverter» e «Nova conversa» desativados
    E assim que a resposta chega, «Reverter» e «Nova conversa» ficam ativos

  # DEPENDE DE: #279 (o assistente escreve comentários como itens do contexto)
  @backend
  Cenário: Nova conversa mantém o comentário do assistente que ainda não foi enviado, com o autor «Assistente»
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 2 pedidos de ontem
    E que o assistente escreveu na resposta ao pedido 1 o comentário «Pavilhão com obra em curso» sobre o Pavilhão Desportivo
    Quando a Ana inicia uma nova conversa
    Então a conversa da Ana tem 0 mensagens
    E o contexto por enviar mantém o comentário «Pavilhão com obra em curso»
    E esse comentário mostra «Assistente» como autor

  @backend
  Cenário: Nova conversa apaga os comentários e as citações enviados, e a marca de comentado que o comentário punha
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 2 pedidos de ontem
    E que o pedido 1 foi enviado com o comentário «Estas interessam, mas a equipa está ocupada até dezembro» sobre a Escola e com a citação «Município de Leiria» da Escola
    Quando a Ana inicia uma nova conversa
    Então a Ana não tem comentários nem citações enviados
    E o lote 1 de «Escola Básica de Marrazes» deixa de ter a marca de comentado para a Ana

  @backend
  Esquema do Cenário: <ação> não repõe o limite diário de pedidos ao assistente
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a Ana já fez 20 pedidos ao assistente hoje, sendo o pedido 1 «o que há hoje até 30 km?»
    Quando a Ana <ação>
    E a Ana pergunta ao assistente «e agora?»
    Então o assistente responde «Atingiu o limite de pedidos ao assistente por hoje.»
    E a conversa da Ana tem 0 mensagens

    Exemplos:
      | ação                               |
      | inicia uma nova conversa           |
      | reverte a conversa até ao pedido 1 |

  @backend
  Cenário: A nova conversa da Ana não apaga a conversa do Bruno
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a conversa da Ana com o assistente já tem 2 pedidos de ontem
    E que a conversa do Bruno com o assistente já tem 3 pedidos de ontem
    Quando a Ana inicia uma nova conversa
    Então a conversa da Ana tem 0 mensagens
    E a conversa do Bruno tem 3 mensagens

  Cenário: Reverter até ao primeiro pedido tira a marca «Conversa resumida» do painel
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «o que há hoje até 30 km?»
    E que a conversa da Ana ficou resumida até ao pedido «o que há hoje até 30 km?»
    Quando a Ana carrega em «Reverter» no pedido «o que há hoje até 30 km?»
    E a Ana carrega em «Reverter conversa»
    Então o painel do assistente não mostra «Conversa resumida»
    E o painel do assistente volta a mostrar os pedidos sugeridos

  Cenário: Reverter o último pedido mantém a marca «Conversa resumida» depois do pedido resumido
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «o que há hoje até 30 km?»
    E que a conversa da Ana ficou resumida até ao pedido «o que há hoje até 30 km?»
    E a Ana enviou ao assistente o pedido «e agora?»
    Quando a Ana carrega em «Reverter» no pedido «e agora?»
    E a Ana carrega em «Reverter conversa»
    Então o painel do assistente mostra «Conversa resumida» depois do pedido «o que há hoje até 30 km?»
    E o painel do assistente continua a mostrar o pedido «o que há hoje até 30 km?» e a resposta do assistente

  Cenário: Nova conversa tira a marca «Conversa resumida» do painel
    Dado que o Prumod tem concursos publicados hoje:
      | concurso                  | quando | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Pavilhão Desportivo       | hoje   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «o que há hoje até 30 km?»
    E que a conversa da Ana ficou resumida até ao pedido «o que há hoje até 30 km?»
    Quando a Ana carrega em «Nova conversa»
    E a Ana carrega em «Nova conversa» na confirmação
    Então o painel do assistente não mostra «Conversa resumida»

  Cenário: Sem sessão iniciada, o servidor recusa reverter uma mensagem e não apaga a conversa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E que a conversa da Ana com o assistente já tem o pedido «o que há hoje até 30 km?»
    E a Ana não tem sessão iniciada
    Quando a Ana reverte a conversa até ao pedido 1 diretamente ao servidor
    Então o servidor recusa o pedido com o código 401
    E a conversa da Ana continua com 1 mensagem

  Esquema do Cenário: Com o acesso <acesso>, o servidor recusa reverter uma mensagem e não apaga a conversa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso <acesso>
    E a Ana tem sessão iniciada
    E que a conversa da Ana com o assistente já tem o pedido «o que há hoje até 30 km?»
    Quando a Ana reverte a conversa até ao pedido 1 diretamente ao servidor
    Então o servidor recusa o pedido com o código 403
    E a conversa da Ana continua com 1 mensagem

    Exemplos:
      | acesso   |
      | pendente |
      | revogado |

  Cenário: O servidor recusa reverter uma mensagem com origem externa e não apaga a conversa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E que a conversa da Ana com o assistente já tem o pedido «o que há hoje até 30 km?»
    Quando a Ana reverte a conversa até ao pedido 1 diretamente ao servidor com origem externa
    Então o servidor recusa o pedido com o código 403
    E a conversa da Ana continua com 1 mensagem

  Esquema do Cenário: O servidor recusa reverter até à posição <posição> e não apaga a conversa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E que a conversa da Ana com o assistente já tem o pedido «o que há hoje até 30 km?»
    Quando a Ana reverte a conversa até à posição <posição> diretamente ao servidor
    Então o servidor recusa o pedido com o código 400
    E a resposta do servidor não pode ficar em cache
    E a conversa da Ana continua com 1 mensagem

    Exemplos:
      | posição    |
      | 0          |
      | 2147483648 |

  Cenário: Sem sessão iniciada, o servidor recusa iniciar uma nova conversa e não apaga a conversa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E que a conversa da Ana com o assistente já tem o pedido «o que há hoje até 30 km?»
    E a Ana não tem sessão iniciada
    Quando a Ana inicia uma nova conversa diretamente ao servidor
    Então o servidor recusa o pedido com o código 401
    E a conversa da Ana continua com 1 mensagem

  Esquema do Cenário: Com o acesso <acesso>, o servidor recusa iniciar uma nova conversa e não apaga a conversa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso <acesso>
    E a Ana tem sessão iniciada
    E que a conversa da Ana com o assistente já tem o pedido «o que há hoje até 30 km?»
    Quando a Ana inicia uma nova conversa diretamente ao servidor
    Então o servidor recusa o pedido com o código 403
    E a conversa da Ana continua com 1 mensagem

    Exemplos:
      | acesso   |
      | pendente |
      | revogado |

  Cenário: O servidor recusa iniciar uma nova conversa com origem externa e não apaga a conversa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E que a conversa da Ana com o assistente já tem o pedido «o que há hoje até 30 km?»
    Quando a Ana inicia uma nova conversa diretamente ao servidor com origem externa
    Então o servidor recusa o pedido com o código 403
    E a conversa da Ana continua com 1 mensagem
