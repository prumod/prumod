# language: pt
Funcionalidade: Alterações de anúncios, lotes com avisos e repetição de anúncios por ler
  Como [utilizador](../../ROLES.md#utilizador)
  Quero que a recolha junte as alterações aos concursos existentes, preserve os lotes e assinale casos raros ou alterações de lotes com ⚠, e recupere os anúncios pendentes
  Para confiar que cada concurso mostra os dados mais recentes, a proveniência completa e os avisos necessários

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Uma alteração junta-se ao concurso existente, atualiza os dados e marca o concurso como «Alterado»
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a recolha de 25/11/2026 já guardou o anúncio de empreitada 1001/2026:
      | designação do contrato  | Requalificação do Moinho          |
      | prazo para apresentação | 01/12/2026 17:00                  |
      | local de execução       | Leiria, Leiria, Marrazes e Barosa |
      | preço base s/IVA        | 200.000,00 EUR                    |
    E que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 2002/2026 que altera 1001/2026:
      | designação do contrato    | Requalificação do Moinho          |
      | prazo para apresentação   | 15/12/2026 17:00                  |
      | local de execução         | Leiria, Leiria, Marrazes e Barosa |
      | preço base s/IVA          | 215.000,00 EUR                    |
      | motivo da alteração       | Prorrogação do prazo              |
      | descrição das alterações  | Novo prazo de entrega             |
    Quando a recolha de 02/12/2026 corre
    Então o Prumod tem um só concurso «Requalificação do Moinho» marcado como «Alterado»
    E o concurso tem data de publicação «25/11/2026», prazo de entrega «15/12/2026 17:00» e estado «Aberto»
    E o lote 1 do concurso tem o valor anunciado «215 000,00 €»
    E o concurso tem os anúncios 1001/2026 e 2002/2026, com o 2002/2026 como anúncio atual, motivo «Prorrogação do prazo» e descrição «Novo prazo de entrega»

  @backend
  Cenário: Numa cadeia de alterações, os dados do concurso vêm do anúncio mais recente da cadeia
    Dado que a recolha já guardou o concurso «Requalificação do Moinho» com o anúncio 1001/2026 (25/11/2026) alterado pelo 2002/2026 (01/12/2026, prazo 15/12/2026 17:00)
    E que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 2003/2026 que altera 2002/2026 com prazo de entrega «22/12/2026 17:00»
    Quando a recolha de 02/12/2026 corre
    Então o concurso «Requalificação do Moinho» tem prazo de entrega «22/12/2026 17:00»
    E o anúncio atual do concurso é 2003/2026
    E o concurso lista os anúncios 1001/2026, 2002/2026 e 2003/2026 por esta ordem

  @backend
  Cenário: Uma alteração cujo anúncio alterado não existe cria o concurso com entrada só de cabeçalho para o anterior
    Dado que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 2002/2026 que altera o anúncio desconhecido 1001/2026 de 25/11/2026:
      | designação do contrato    | Requalificação do Moinho          |
      | prazo para apresentação   | 15/12/2026 17:00                  |
      | local de execução         | Leiria, Leiria, Marrazes e Barosa |
      | motivo da alteração       | Retificação de erros              |
    Quando a recolha de 02/12/2026 corre
    Então o Prumod tem o concurso «Requalificação do Moinho» marcado como «Alterado»
    E o concurso tem data de publicação «25/11/2026»
    E o concurso tem o anúncio 1001/2026 de 25/11/2026 sem ligação, seguido do anúncio 2002/2026 como anúncio atual

  @backend
  Cenário: Um anúncio original que chega depois da alteração completa a proveniência sem substituir os dados atuais
    Dado que o Prumod tem o concurso «Requalificação do Moinho» criado pela alteração 2002/2026 (prazo 15/12/2026 17:00, valor 215 000,00 €) com entrada só de cabeçalho para 1001/2026 de 25/11/2026
    E que a recolha lê agora o anúncio original 1001/2026 de 25/11/2026 (prazo 01/12/2026 17:00, valor 200 000,00 €) com a sua ligação ao Diário da República
    Quando a recolha processa o anúncio 1001/2026
    Então o concurso «Requalificação do Moinho» mantém o anúncio 2002/2026 como anúncio atual
    E o concurso mantém o prazo de entrega «15/12/2026 17:00» e o valor anunciado «215 000,00 €» no lote 1
    E o anúncio 1001/2026 passa a ter a sua ligação ao Diário da República

  @backend
  Cenário: Repetir a recolha de uma alteração não duplica o anúncio nem os lotes
    Dado que o Prumod já tem o concurso «Requalificação do Moinho» com o anúncio 1001/2026 e a alteração 2002/2026
    E o Diário da República continua a publicar o anúncio 2002/2026 em 02/12/2026
    Quando a recolha de 02/12/2026 corre outra vez
    Então o concurso «Requalificação do Moinho» mantém exatamente 2 anúncios e 1 lote

  @backend
  Cenário: Uma alteração com motivo «Intenção de cancelamento» coloca o concurso nesse estado, mesmo com prazo por vencer
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que a recolha de 25/11/2026 já guardou o concurso «Pavilhão Desportivo» do anúncio 1001/2026 com prazo de entrega «14/12/2026 17:00»
    E que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 2002/2026 que altera 1001/2026 com prazo de entrega «14/12/2026 17:00» e motivo «Intenção de cancelamento»
    Quando a recolha de 02/12/2026 corre
    Então o concurso «Pavilhão Desportivo» fica marcado como «Alterado»
    E o concurso «Pavilhão Desportivo» fica com o estado «Intenção de cancelamento»
    Mas o lote 1 do concurso não fica marcado com aviso ⚠

  @backend
  Cenário: Os lotes de uma alteração associam-se pelo número do lote e mantêm a sua identidade, mesmo noutra ordem
    Dado que o Prumod tem o concurso «Reabilitação de Escolas» do anúncio 1001/2026 com os lotes:
      | identificador | obra             | valor anunciado |
      | LOT-0001      | Escola Norte     | 100 000,00 €    |
      | LOT-0002      | Escola Sul       | 200 000,00 €    |
    E que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 com os lotes por esta ordem:
      | identificador | obra                 | valor anunciado |
      | LOT-0002      | Escola Sul revista   | 220 000,00 €    |
      | LOT-0001      | Escola Norte revista | 110 000,00 €    |
    Quando a recolha de 02/12/2026 corre
    Então o lote 1 mantém a sua identidade de lote e passa a ter a obra «Escola Norte revista» e o valor «110 000,00 €»
    E o lote 2 mantém a sua identidade de lote e passa a ter a obra «Escola Sul revista» e o valor «220 000,00 €»
    Mas o concurso não fica marcado com ⚠ «Lotes alterados no anúncio»

  @backend
  Cenário: Um concurso sem lotes tem o lote 1 implícito, que se associa a LOT-0001 numa alteração mantendo a identidade
    Dado que o Prumod tem o concurso sem lotes «Requalificação do Moinho» do anúncio 1001/2026 com o lote 1 implícito
    E que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 com o lote «LOT-0001» e o valor «215 000,00 €»
    Quando a recolha de 02/12/2026 corre
    Então o concurso «Requalificação do Moinho» mantém 1 lote com a mesma identidade de lote e o valor «215 000,00 €»
    Mas o concurso não fica marcado com ⚠ «Lotes alterados no anúncio»

  @backend
  Cenário: Uma alteração com um novo número de lote acrescenta esse lote e marca «Lotes alterados no anúncio»
    Dado que o Prumod tem o concurso «Reabilitação de Escolas» do anúncio 1001/2026 com o lote «LOT-0001»
    E que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 com os lotes «LOT-0001» e «LOT-0002»
    Quando a recolha de 02/12/2026 corre
    Então o concurso «Reabilitação de Escolas» tem os lotes 1 e 2
    E o lote 1 mantém a sua identidade de lote
    E o concurso fica marcado com ⚠ «Lotes alterados no anúncio»

  @backend
  Cenário: Uma alteração em que falta um lote mantém o lote anterior e marca «Lotes alterados no anúncio»
    Dado que o Prumod tem o concurso «Reabilitação de Escolas» do anúncio 1001/2026 com os lotes «LOT-0001» e «LOT-0002»
    E que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 apenas com o lote «LOT-0001»
    Quando a recolha de 02/12/2026 corre
    Então o concurso «Reabilitação de Escolas» mantém os lotes 1 e 2 com a mesma identidade de lote
    E o lote 2 conserva os seus dados anteriores
    E o concurso fica marcado com ⚠ «Lotes alterados no anúncio»

  @backend
  Cenário: Uma alteração que substitui um número de lote por outro mantém o anterior, acrescenta o novo e marca «Lotes alterados no anúncio»
    Dado que o Prumod tem o concurso «Reabilitação de Escolas» do anúncio 1001/2026 com os lotes «LOT-0001» e «LOT-0002»
    E que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 com os lotes «LOT-0001» e «LOT-0003»
    Quando a recolha de 02/12/2026 corre
    Então o concurso «Reabilitação de Escolas» tem os lotes 1, 2 e 3
    E os lotes 1 e 2 mantêm a sua identidade de lote
    E o concurso fica marcado com ⚠ «Lotes alterados no anúncio»

  @backend
  Esquema do Cenário: A recolha guarda os anúncios com casos raros de localização ou dados em falta com o respetivo ⚠, sem os deixar por ler
    Dado que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 28460/2026 em que <caso>
    Quando a recolha de 02/12/2026 corre
    Então o Prumod tem o concurso do anúncio 28460/2026
    E o lote 1 do concurso tem o aviso ⚠ «<motivo>»
    Mas a recolha de 02/12/2026 não tem o anúncio 28460/2026 por ler

    Exemplos:
      | caso                                              | motivo                                    |
      | o lote indica vários locais de execução           | Vários locais                             |
      | o lote indica um concelho que a CAOP não tem      | Localização desconhecida                  |
      | o lote não indica o preço base                    | Valor não indicado no anúncio             |
      | o concurso não indica o prazo de entrega          | Prazo de entrega não indicado no anúncio  |

  @backend
  Cenário: Quando a tabela de prefixos CPV muda, a recolha seguinte recalcula a categoria do CPV dos lotes existentes
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» com o CPV «45453000» e a categoria do CPV «Por classificar»
    E que a tabela de prefixos CPV foi atualizada de modo que o prefixo «45453000» passa a corresponder a «Edifícios e património construído»
    Quando a recolha de 02/12/2026 corre
    Então o lote 1 do concurso «Obra de teste» passa a ter a categoria do CPV «Edifícios e património construído»

  @backend @system
  Cenário: A repetição de anúncios por ler lê e junta os anúncios pendentes até não restar nenhum por ler
    Dado que a recolha de 01/12/2026 guardou o concurso do anúncio 1001/2026 e deixou por ler os anúncios 2002/2026 (alteração a 1001/2026) e 28460/2026 (lote com vários locais)
    Quando corre a repetição dos anúncios por ler
    Então o concurso do anúncio 1001/2026 fica marcado como «Alterado» com o anúncio 2002/2026
    E o Prumod tem o concurso do anúncio 28460/2026 com ⚠ «Vários locais»
    E não resta nenhum anúncio por ler

  Cenário: Um concurso alterado mostra «Alterado» na tabela e a sequência de anúncios na consulta
    Dado que o Prumod tem o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Leiria, Marrazes e Barosa e os anúncios:
      | tipo      | número    | data de publicação | motivo               | descrição das alterações | ligação                                           |
      | Anúncio   | 1001/2026 | 25/11/2026         |                      |                          | sem ligação                                       |
      | Alteração | 2002/2026 | 02/12/2026         | Prorrogação do prazo | Novo prazo de entrega    | https://diariodarepublica.pt/dr/detalhe/2002-2026 |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Então a Ana vê a marca «Alterado» na linha do concurso na tabela
    Quando a Ana abre o concurso «Requalificação do Moinho» na tabela
    Então a Ana vê na consulta a marca «Alterado»
    E a Ana vê na consulta os anúncios 1001/2026 (sem ligação) e 2002/2026 (com motivo «Prorrogação do prazo», descrição «Novo prazo de entrega» e ligação), por esta ordem

  Cenário: Um lote com avisos mostra ⚠ e os motivos na tabela e na consulta
    Dado que o Prumod tem o concurso «Obra com Avisos» com prazo de entrega não indicado, marca «Lotes alterados no anúncio», e o lote 1 com o local «Vários locais» e valor anunciado não indicado
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Então a Ana vê na linha do lote na tabela o valor «—» e os avisos ⚠ «Vários locais», «Valor não indicado no anúncio», «Lotes alterados no anúncio» e «Prazo de entrega não indicado no anúncio»
    Quando a Ana abre o concurso «Obra com Avisos» na tabela
    Então a Ana vê na consulta o valor «Não indicado» e os avisos ⚠ «Vários locais», «Valor não indicado no anúncio», «Lotes alterados no anúncio» e «Prazo de entrega não indicado no anúncio»
