# language: pt
Funcionalidade: Consultar um concurso e os seus anúncios
  Como [utilizador](../../ROLES.md#utilizador)
  Quero abrir um concurso e ver a entidade adjudicante, os prazos, a plataforma, os lotes e os anúncios do Diário da República
  Para decidir se vale a pena analisar a participação e confirmar os dados no anúncio de origem

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: A consulta mostra os dados do concurso e, em cada lote, o local, a distância, o valor, o prazo de execução e a categoria
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», da entidade «Município de Leiria», publicado em 02/12/2026, com prazo de entrega 14/12/2026 17:00 na plataforma «AcinGov»
    E que o Prumod tem o lote 1 desse concurso:
      | obra              | Requalificação da Escola Básica de Marrazes |
      | categoria do CPV  | Edifícios e património construído           |
      | valor anunciado   | 412 000 €                                   |
      | prazo de execução | 180 dias                                    |
      | distrito          | Leiria                                      |
      | concelho          | Leiria                                      |
      | freguesia         | União das freguesias de Marrazes e Barosa   |
    Quando a Ana abre o concurso «Requalificação da Escola Básica de Marrazes»
    Então a consulta mostra o concurso:
      | entidade adjudicante | Município de Leiria |
      | publicação           | 02/12/2026          |
      | prazo de entrega     | 14/12/2026 17:00    |
      | plataforma           | AcinGov             |
      | estado               | Aberto              |
    E a linha do lote 1 do concurso «Requalificação da Escola Básica de Marrazes» mostra:
      | obra              | Requalificação da Escola Básica de Marrazes |
      | categoria         | Edifícios e património construído           |
      | valor anunciado   | 412 000 €                                   |
      | prazo de execução | 180 dias                                    |
      | distrito          | Leiria                                      |
      | concelho          | Leiria                                      |
      | freguesia         | União das freguesias de Marrazes e Barosa   |
      | distância         | 4 km                                        |

  @backend
  Cenário: A consulta lista os anúncios do concurso do mais antigo ao mais recente, cada um com a sua ligação, e marca o concurso como alterado
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Requalificação do Moinho» com os anúncios:
      | tipo       | número    | data de publicação | motivo                 | ligação                                           |
      | Alteração  | 2002/2026 | 01/12/2026         | Prorrogação do prazo   | https://diariodarepublica.pt/dr/detalhe/2002-2026 |
      | Anúncio    | 1001/2026 | 25/11/2026         |                        | https://diariodarepublica.pt/dr/detalhe/1001-2026 |
      | Alteração  | 2003/2026 | 02/12/2026         | Retificação de lotes   | sem ligação                                       |
    Quando a Ana abre o concurso «Requalificação do Moinho»
    Então a consulta lista os anúncios por esta ordem:
      | tipo       | número    | data de publicação | motivo                 | ligação                                           |
      | Anúncio    | 1001/2026 | 25/11/2026         |                        | https://diariodarepublica.pt/dr/detalhe/1001-2026 |
      | Alteração  | 2002/2026 | 01/12/2026         | Prorrogação do prazo   | https://diariodarepublica.pt/dr/detalhe/2002-2026 |
      | Alteração  | 2003/2026 | 02/12/2026         | Retificação de lotes   | sem ligação                                       |
    E a consulta marca o concurso como «Alterado»

  @backend
  Esquema do Cenário: A consulta mostra o estado do concurso
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Obra de teste» com prazo de entrega <prazo de entrega> e intenção de cancelamento <intenção de cancelamento>
    Quando a Ana abre o concurso «Obra de teste»
    Então a consulta mostra o estado «<estado>»

    Exemplos:
      | prazo de entrega | intenção de cancelamento | estado                   |
      | 14/12/2026 17:00 | não                      | Aberto                   |
      | 01/12/2026 17:00 | não                      | Prazo terminado          |
      | 14/12/2026 17:00 | sim                      | Intenção de cancelamento |
      | não indicado     | não                      | Prazo não indicado       |

  @backend
  Cenário: A consulta só lista os lotes dentro do raio, mesmo que o concurso tenha lotes fora dele
    Dado que o Prumod tem os lotes:
      | concurso      | lote | distrito | concelho | freguesia                                 |
      | Obra de teste | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Obra de teste | 2    | Coimbra  | Coimbra  | Todas                                     |
    Quando a Ana abre o concurso «Obra de teste»
    Então a consulta lista os lotes:
      | lote | distância |
      | 1    | 4 km      |
    Mas a consulta não lista o lote 2

  @backend
  Cenário: Um concurso sem lotes dentro do raio não abre, e a descoberta diz porquê
    Dado que o Prumod tem o lote 1 do concurso «Obra distante» a 62 km da empresa
    Quando a Ana abre o concurso «Obra distante»
    Então a descoberta recusa abrir o concurso com a mensagem «O concurso está fora do raio de pesquisa de 50 km»
    E a consulta não abre nenhum concurso

  Cenário: Voltar atrás no navegador fecha o concurso em consulta e mantém os filtros
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a distância da tabela é de 30 km
    E que a Ana tem o concurso «Obra de teste» em consulta
    Quando a Ana volta atrás no navegador
    Então a consulta não está aberta
    E a distância da tabela continua a ser de 30 km

  Cenário: Alterar um filtro mantém a consulta aberta, mesmo quando o concurso deixa de estar listado
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem o concurso «Obra de teste» em consulta
    Quando a Ana filtra os lotes por:
      | filtro | valor           |
      | estado | Prazo terminado |
    Então a consulta continua a mostrar o concurso «Obra de teste»
    Quando a Ana volta à lista
    Então a consulta não está aberta
    E a tabela não lista o concurso «Obra de teste»

  Cenário: Num concurso com lotes idênticos nos dados do anúncio, a consulta agrupa-os e alterar a categoria atualiza todos os lotes do grupo
    Dado que o Prumod tem os lotes idênticos 2 e 3 e o lote distinto 1 do concurso «Reabilitação de Escolas» em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre o concurso «Reabilitação de Escolas» na tabela
    Então a consulta agrupa os lotes 2 e 3 com «Iguais nos dados do anúncio»
    Quando a Ana altera a categoria do grupo de lotes 2 e 3 para «3.ª Obras hidráulicas»
    Então o grupo de lotes 2 e 3 mostra a categoria «3.ª Obras hidráulicas» com origem «manual»
    Quando a Ana volta à lista
    Então a tabela mostra os lotes 2 e 3 de «Reabilitação de Escolas» com a categoria «3.ª Obras hidráulicas»

  Cenário: Uma recusa ao guardar a categoria na consulta mantém-se visível depois de a consulta atualizar
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a empresa definiu a categoria do lote 1 como «1.ª Edifícios e património construído»
    E que a Ana tem o concurso «Escola Básica de Marrazes» em consulta
    E que outra pessoa da empresa repôs entretanto a categoria do CPV do lote 1
    Quando a Ana carrega em «Repor categoria do CPV» na categoria do lote 1
    Então a Ana vê o aviso «O lote não tem categoria manual para repor.» mesmo depois de a consulta atualizar

  Cenário: Recarregar a página mantém a consulta do concurso
    Dado que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem o concurso «Obra de teste» em consulta
    Quando a Ana recarrega a página
    Então a consulta continua a mostrar o concurso «Obra de teste»

  Cenário: Um endereço com um concurso que já não existe mostra a recusa e deixa o concurso de fora do endereço
    Dado que o endereço da descoberta leva um concurso que não existe
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre a descoberta com esse endereço
    Então a descoberta mostra a recusa «O concurso já não existe»
    E o endereço da descoberta deixa de levar um concurso

  Cenário: Um endereço com um concurso fora do raio mostra a recusa e deixa o concurso de fora do endereço
    Dado que o Prumod tem o lote 1 do concurso «Obra distante» em Coimbra, Coimbra, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre a descoberta com o concurso «Obra distante» no endereço
    Então a descoberta mostra a recusa «O concurso está fora do raio de pesquisa de 50 km»
    E o endereço da descoberta deixa de levar um concurso

  Cenário: Voltar a abrir um concurso que foi recusado mostra o resultado de agora, não a recusa guardada
    Dado que o Prumod tem o lote 1 do concurso «Obra distante» em Coimbra, Coimbra, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu a descoberta com o concurso «Obra distante» no endereço
    E a descoberta mostrou a recusa «O concurso está fora do raio de pesquisa de 50 km»
    E que o Prumod passa a ter o lote 2 do concurso «Obra distante» em Leiria, Leiria, Marrazes e Barosa
    E a Ana filtrou os lotes por:
      | filtro    | valor |
      | distância | 40 km |
    Quando a Ana abre o concurso «Obra distante» na tabela
    Então a consulta continua a mostrar o concurso «Obra distante»
    E a descoberta já não mostra nenhuma recusa
