# language: pt
Funcionalidade: Alterações de dados pelo assistente, com confirmação ou desligadas
  Como [utilizador](../../ROLES.md#utilizador)
  Quero escolher em «Opções» se o assistente altera dados, e ver cada alteração com o valor antigo e o novo
  Para que o assistente só mude o perfil da empresa e a categoria de um lote com a minha decisão

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Com o modo «Confirmar» por omissão, uma alteração de dados espera «Confirmar?» e não muda nada
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o modo de alterações da Ana é o modo por omissão, «Confirmar»
    Quando a Ana pede ao assistente «muda o nome da empresa para Prumod Leiria»
    Então o assistente executa o passo «updateCompanyProfile» com o resultado «awaitingConfirmation»
    E a conversa da Ana mostra a pergunta «Confirmar?»
    E o nome da empresa continua a ser «Prumod de teste»

  @backend
  Cenário: Ao confirmar, o assistente aplica a alteração e continua o mesmo pedido
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o modo de alterações da Ana é «Confirmar»
    Quando a Ana pede ao assistente «muda o nome da empresa para Prumod Leiria e mostra o que há hoje até 30 km»
    E a Ana confirma a alteração do nome
    Então o passo «updateCompanyProfile» mostra a alteração de «Prumod de teste» para «Prumod Leiria»
    E o nome da empresa passa a ser «Prumod Leiria»
    E o assistente executa depois o passo «searchLotes» com o resultado «applied»

  @backend
  Cenário: Depois de confirmar, uma ação sobre o que é mostrado aplica-se logo e a vista fica na resposta
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o modo de alterações da Ana é «Confirmar»
    Quando a Ana pede ao assistente «muda o nome da empresa para Prumod Leiria e mostra só os concursos até 30 km»
    E a Ana confirma a alteração do nome
    Então o assistente executa depois o passo «setFilters» com o resultado «applied»
    E a vista devolvida pela confirmação filtra por distância até 30 km

  @backend
  Cenário: Uma alteração sem resposta fica «Não confirmada» quando a pessoa faz um novo pedido
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a Ana tem a alteração do nome «Prumod Leiria» à espera de «Confirmar?»
    Quando a Ana pergunta ao assistente «e os concursos de hoje?»
    Então o passo da alteração do nome fica «Não confirmada»
    E o nome da empresa continua a ser «Prumod de teste»

  @backend
  Cenário: Com o modo «Desligado», uma alteração é recusada com «dataChangesOff» e a resposta diz onde a pessoa liga as alterações
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a Ana escolheu o modo «Desligado»
    Quando a Ana pede ao assistente «muda o nome da empresa para Prumod Leiria»
    Então o passo «updateCompanyProfile» é recusado com o motivo «dataChangesOff»
    E o efeito do passo e a resposta do assistente indicam «Opções» para ligar as alterações de dados
    E o nome da empresa continua a ser «Prumod de teste»

  @backend
  Cenário: Com o modo «Desligado», as ações sobre o que é mostrado aplicam-se logo
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a Ana escolheu o modo «Desligado»
    Quando a Ana pede ao assistente «mostra só os concursos até 30 km»
    Então o passo «setFilters» termina com o resultado «applied»
    E a vista devolvida filtra por distância até 30 km

  @backend
  Cenário: O modo de alterações é de cada pessoa
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a Ana escolheu o modo «Desligado»
    Quando o Bruno pede ao assistente «muda o nome da empresa para Prumod Leiria»
    Então o passo «updateCompanyProfile» fica com o resultado «awaitingConfirmation» para o Bruno

  @backend
  Cenário: Confirmar uma alteração que já não está pendente é recusado e não aplica nada outra vez
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a Ana tem a alteração do nome «Prumod Leiria» à espera de «Confirmar?»
    E que a Ana já confirmou essa alteração
    Quando a Ana confirma a mesma alteração outra vez
    Então o servidor responde com o código 409
    E o nome da empresa continua a ser «Prumod Leiria»

  @backend
  Cenário: Confirmar depois de mudar o modo para «Desligado» não altera dados
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a Ana tem a alteração do nome «Prumod Leiria» à espera de «Confirmar?»
    E que a Ana muda o modo para «Desligado»
    Quando a Ana confirma a alteração do nome
    Então o passo «updateCompanyProfile» é recusado com o motivo «dataChangesOff»
    E o nome da empresa continua a ser «Prumod de teste»

  @backend
  Cenário: Mudar a categoria de um lote pelo assistente, depois de confirmar, mostra a categoria antiga e a nova
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    Quando a Ana pede ao assistente «põe o lote 1 de Escola Básica de Marrazes na categoria 1.ª Edifícios e património construído»
    E a Ana confirma a alteração da categoria
    Então o passo «setLoteCategoria» mostra a alteração de «Por classificar», com origem «CPV», para «1.ª Edifícios e património construído», com origem «manual»
    E o lote 1 de «Escola Básica de Marrazes» mostra a categoria «1.ª Edifícios e património construído» com origem «manual»

  @backend
  Cenário: Repor a categoria do CPV de um lote pelo assistente, depois de confirmar, volta à categoria do CPV
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a empresa definiu a categoria do lote 1 como «1.ª Edifícios e património construído»
    Quando a Ana pede ao assistente «repõe a categoria do CPV do lote 1 de Escola Básica de Marrazes»
    E a Ana confirma a reposição da categoria
    Então o passo «setLoteCategoria» mostra a alteração de «1.ª Edifícios e património construído», com origem «manual», para «Por classificar», com origem «CPV»
    E o lote 1 de «Escola Básica de Marrazes» mostra a categoria «Por classificar» com origem «CPV»

  @backend
  Cenário: Uma confirmação continua o pedido dentro dos mesmos 10 passos
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o modelo do assistente pede 9 pesquisas, depois a alteração do nome e, depois da confirmação, mais uma pesquisa
    Quando a Ana pede ao assistente «pesquisa, muda o nome e pesquisa outra vez»
    E a Ana confirma a alteração do nome
    Então o passo «updateCompanyProfile» é o 10.º passo do pedido, com o resultado «applied»
    E a pesquisa seguinte é recusada com o motivo «actionLimit»

  Cenário: O modo de alterações do assistente vem em «Confirmar» e pode mudar-se para «Desligado» em «Opções»
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre «Opções»
    Então a Ana vê o modo das alterações do assistente com «Confirmar» escolhido
    Quando a Ana escolhe «Desligado» em «Opções»
    E a Ana recarrega a página
    Então o modo das alterações do assistente continua «Desligado»

  Cenário: A alteração pendente aparece no painel do assistente com o valor antigo e o novo, e confirma-se no painel
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana pergunta ao assistente «muda o nome da empresa para Prumod Leiria»
    Então a Ana vê no painel do assistente «Confirmar?» com a alteração de «Prumod de teste» para «Prumod Leiria» e os botões «Confirmar» e «Cancelar»
    Quando a Ana clica em «Confirmar» no painel do assistente
    Então a Ana vê no painel do assistente o passo com a alteração de «Prumod de teste» para «Prumod Leiria»

  Cenário: Sem sessão iniciada, o servidor recusa a escolha do modo das alterações do assistente
    Dado que a Ana não tem sessão iniciada
    Quando a Ana envia ao servidor, diretamente, a escolha do modo das alterações do assistente
    Então o servidor recusa o pedido com o código 401

  Cenário: Sem sessão iniciada, o servidor recusa com o código 401 uma escolha de modo inválida
    Dado que a Ana não tem sessão iniciada
    Quando a Ana envia ao servidor, diretamente, uma escolha inválida do modo das alterações do assistente
    Então o servidor recusa o pedido com o código 401

  Esquema do Cenário: Sem o acesso aprovado, o servidor recusa a escolha do modo das alterações do assistente, mesmo inválida
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso <acesso>
    E a Ana tem sessão iniciada
    Quando a Ana envia ao servidor, diretamente, uma escolha inválida do modo das alterações do assistente
    Então o servidor recusa o pedido com o código 403

    Exemplos:
      | acesso   |
      | pendente |
      | revogado |

  Esquema do Cenário: O servidor recusa com origem externa a escolha do modo das alterações do assistente, mesmo inválida
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana envia ao servidor, diretamente, <escolha> do modo das alterações do assistente com origem externa
    Então o servidor recusa o pedido com o código 403

    Exemplos:
      | escolha              |
      | a escolha            |
      | uma escolha inválida |

  Cenário: Sem sessão iniciada, o servidor recusa a confirmação de alterações do assistente
    Dado que a Ana não tem sessão iniciada
    Quando a Ana envia ao servidor, diretamente, a confirmação de alterações do assistente
    Então o servidor recusa o pedido com o código 401

  Esquema do Cenário: Sem o acesso aprovado, o servidor recusa a confirmação de alterações do assistente
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso <acesso>
    E a Ana tem sessão iniciada
    Quando a Ana envia ao servidor, diretamente, a confirmação de alterações do assistente
    Então o servidor recusa o pedido com o código 403

    Exemplos:
      | acesso   |
      | pendente |
      | revogado |

  Cenário: O servidor recusa com origem externa a confirmação de alterações do assistente
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana envia ao servidor, diretamente, a confirmação de alterações do assistente com origem externa
    Então o servidor recusa o pedido com o código 403

  Cenário: O servidor recusa que o Bruno confirme a alteração pendente da Ana
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E que o Bruno tem o e-mail verificado "bruno@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E o Bruno tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «muda o nome da empresa para Prumod Leiria»
    Quando o Bruno envia ao servidor, diretamente, a confirmação da alteração pendente da Ana
    Então o servidor recusa o pedido com o código 409
    E a alteração do nome da Ana continua à espera de resposta

  Cenário: Um novo pedido deixa a alteração pendente «Não confirmada» no painel, sem os botões
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «muda o nome da empresa para Prumod Leiria»
    Quando a Ana pergunta ao assistente «o que há hoje até 30 km?»
    Então a Ana vê no painel do assistente a alteração de «Prumod de teste» para «Prumod Leiria» como «Não confirmada»
    E a Ana não vê os botões «Confirmar» e «Cancelar» no painel do assistente

  Cenário: Depois de confirmar no painel, o cabeçalho da descoberta mostra o novo nome sem recarregar a página
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «muda o nome da empresa para Prumod Leiria»
    Quando a Ana clica em «Confirmar» no painel do assistente
    Então a Ana vê no cabeçalho da descoberta o nome «Prumod Leiria»

  Cenário: Quando a resposta a uma confirmação se perde depois de o servidor a guardar, o painel e o cabeçalho mostram a alteração aplicada sem recarregar a página
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «muda o nome da empresa para Prumod Leiria»
    E a resposta à próxima confirmação da Ana perde-se depois de o servidor a guardar
    Quando a Ana clica em «Confirmar» no painel do assistente
    Então a Ana vê no painel do assistente o aviso «Houve um erro ao enviar a resposta ao assistente. O painel mostra o que ficou guardado.»
    E a Ana vê no painel do assistente o passo com a alteração de «Prumod de teste» para «Prumod Leiria»
    E a Ana não vê os botões «Confirmar» e «Cancelar» no painel do assistente
    E a Ana vê no cabeçalho da descoberta o nome «Prumod Leiria»

  Cenário: Depois de confirmar no painel, a descoberta mostra a vista que o assistente deixou
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana enviou ao assistente o pedido «muda o nome da empresa para Prumod Leiria e mostra só os concursos até 30 km»
    Quando a Ana clica em «Confirmar» no painel do assistente
    Então a Ana vê o filtro de distância em 30 km
