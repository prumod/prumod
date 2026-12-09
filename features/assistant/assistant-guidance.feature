# language: pt
Funcionalidade: Orientação, prazos mais urgentes e respeito pelo raio no assistente
  Como [utilizador](../../ROLES.md#utilizador)
  Quero ver pedidos sugeridos antes do primeiro pedido, encontrar e consultar concursos pelo assistente dentro do raio, obter os prazos mais urgentes sem prazos desconhecidos e receber respostas claras quando um pedido é ambíguo ou fora do que o assistente sabe fazer
  Para usar o assistente com confiança nos pedidos mais comuns do dia a dia

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: O assistente lê os dados de um concurso dentro do raio
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», da entidade «Município de Leiria», publicado em 20/10/2026, com prazo de entrega 28/10/2026 17:00 na plataforma «AcinGov»
    E que o Prumod tem o lote 1 desse concurso:
      | obra              | Requalificação da Escola Básica de Marrazes |
      | categoria do CPV  | Edifícios e património construído           |
      | valor anunciado   | 412 000 €                                   |
      | prazo de execução | 180 dias                                    |
      | distrito          | Leiria                                      |
      | concelho          | Leiria                                      |
      | freguesia         | União das freguesias de Marrazes e Barosa   |
    Quando o assistente lê o concurso «Requalificação da Escola Básica de Marrazes» através de «getConcurso»
    Então o passo «getConcurso» tem o tipo «read» e termina com o resultado «applied»
    E o resultado inclui a entidade «Município de Leiria», o prazo de entrega «28/10/2026 17:00», a plataforma «AcinGov» e o valor «412 000 €»

  @backend
  Cenário: O assistente recusa ler um concurso fora do raio sem expor os seus dados
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Biblioteca Municipal de Coimbra», da entidade «Município de Coimbra», com o lote 1 a 62 km da empresa e valor anunciado 950 000 €
    Quando o assistente lê o concurso «Biblioteca Municipal de Coimbra» através de «getConcurso»
    Então o passo «getConcurso» é recusado com o motivo «outsideRadius»
    E o resultado diz que o concurso está a 62 km, fora do raio de pesquisa de 50 km
    E o resultado não inclui «Município de Coimbra» nem «950 000 €»

  @backend
  Cenário: O assistente encontra um concurso pelo nome dentro do raio
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando o assistente procura o concurso pelo nome «mercado de Pombal» através de «findConcurso»
    Então o passo «findConcurso» tem o tipo «read» e termina com o resultado «applied»
    E o resultado devolve o candidato «Mercado Municipal de Pombal» a 23 km, indicando se está listado

  @backend
  Cenário: Quando o nome corresponde a vários concursos dentro do raio, o assistente devolve os candidatos e pergunta qual
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                                  | distrito | concelho | freguesia |
      | Remodelação do Mercado Municipal de Pombal | Leiria  | Pombal   | Todas     |
      | Cobertura do Mercado de Pombal            | Leiria   | Pombal   | Todas     |
    Quando a Ana pergunta ao assistente «abre o mercado de Pombal»
    Então o passo «findConcurso» termina com o resultado «applied» e devolve os dois candidatos «Remodelação do Mercado Municipal de Pombal» e «Cobertura do Mercado de Pombal»
    E a resposta do assistente apresenta os dois concursos e pergunta qual deles a Ana pretende

  @backend
  Cenário: Quando o concurso procurado pelo nome está fora do raio, o assistente devolve apenas o título, a distância e o raio
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Biblioteca Municipal de Coimbra», da entidade «Município de Coimbra», com o lote 1 a 62 km da empresa e valor anunciado 950 000 €
    Quando a Ana pergunta ao assistente «abre a biblioteca de Coimbra»
    Então o passo «findConcurso» devolve apenas o título «Biblioteca Municipal de Coimbra», a distância «62 km» e o raio «50 km»
    E a resposta do assistente informa que «Biblioteca Municipal de Coimbra» está a 62 km e que o raio da empresa é 50 km
    Mas a resposta do assistente não refere «Município de Coimbra» nem «950 000 €»

  @backend
  Cenário: Quando o nome corresponde a concursos dentro e fora do raio, o assistente devolve o candidato dentro do raio e apenas título, distância e raio para o de fora
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                    | entidade adjudicante | distrito | concelho | freguesia | valor anunciado |
      | Mercado Municipal de Pombal | Município de Pombal  | Leiria   | Pombal   | Todas     | 300 000 €       |
      | Mercado Municipal de Coimbra | Município de Coimbra | Coimbra | Coimbra  | Todas     | 950 000 €       |
    Quando o assistente procura o concurso pelo nome «Mercado Municipal» através de «findConcurso»
    Então o passo «findConcurso» termina com o resultado «applied»
    E o resultado devolve dentro do raio o candidato «Mercado Municipal de Pombal» com identificador, distância «23 km» e indicação se está listado
    E o resultado devolve fora do raio apenas o título «Mercado Municipal de Coimbra», a distância «61 km» e o raio «50 km»
    Mas o resultado não inclui o identificador, «Município de Coimbra» nem «950 000 €»

  @backend
  Cenário: Quando nenhum concurso corresponde ao nome procurado, o assistente informa que não encontrou resultados
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando o assistente procura o concurso pelo nome «Ponte de Santarém» através de «findConcurso»
    Então o passo «findConcurso» termina com o resultado «applied» e não devolve candidatos

  @backend
  Cenário: A pesquisa dos prazos mais urgentes filtra por «Aberto», ordena por prazo de entrega e deixa os prazos desconhecidos por último
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                                    | prazo de entrega |
      | Requalificação do Moinho                    | 24/10/2026 12:00 |
      | Requalificação da Escola Básica de Marrazes | 28/10/2026 17:00 |
      | Pavilhão Desportivo                         | 05/11/2026 17:00 |
      | Mercado Municipal de Pombal                 | não indicado     |
      | Estrada Municipal Antiga                    | 20/10/2026 17:00 |
    Quando o assistente pesquisa os concursos abertos, por prazo de entrega, através de «searchLotes»
    Então o resultado lista os concursos «Requalificação do Moinho», «Requalificação da Escola Básica de Marrazes», «Pavilhão Desportivo» e «Mercado Municipal de Pombal», por esta ordem
    E o prazo de «Requalificação do Moinho» é 24/10/2026 12:00 e o de «Requalificação da Escola Básica de Marrazes» é 28/10/2026 17:00
    E o prazo de «Mercado Municipal de Pombal» não está indicado
    Mas o resultado não inclui «Estrada Municipal Antiga»

  @backend
  Cenário: Com um só prazo conhecido, o concurso de prazo desconhecido vem depois dele
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                    | prazo de entrega |
      | Mercado Municipal de Pombal | não indicado     |
      | Requalificação do Moinho    | 24/10/2026 12:00 |
    Quando o assistente pesquisa os concursos abertos, por prazo de entrega, através de «searchLotes»
    Então o resultado lista os concursos «Requalificação do Moinho» e «Mercado Municipal de Pombal», por esta ordem
    E o prazo de «Mercado Municipal de Pombal» não está indicado

  @backend
  Cenário: Quando o pedido pede uma opinião ou está fora do que sabe fazer, o assistente diz o que não sabe fazer e lista o que sabe fazer
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    Quando a Ana pergunta ao assistente «qual é a melhor obra para nós?»
    Então a resposta do assistente diz que não sabe fazer isso
    E a resposta do assistente lista o que sabe fazer (pesquisar lotes, encontrar concursos pelo nome, consultar concursos dentro do raio de pesquisa, filtrar, incluindo por locais e por datas, ordenar, abrir e fechar concursos, comparar e selecionar lotes, comentar lotes ou locais, citar excertos, abrir os ecrãs e alterar o perfil da empresa e a categoria de um lote)

  @backend
  Cenário: Quando só sabe fazer parte do pedido, o assistente executa essa parte e diz o que não fez
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                  | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
    Quando a Ana pergunta ao assistente «mostra os concursos até 30 km e diz-me qual dá mais lucro»
    Então o assistente executa a pesquisa até 30 km
    E a resposta do assistente apresenta o concurso «Escola Básica de Marrazes»
    E a resposta do assistente diz que não consegue calcular qual dá mais lucro

  Cenário: Antes do primeiro pedido, o painel do assistente mostra pedidos sugeridos
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre a descoberta
    Então a Ana vê pedidos sugeridos no painel do assistente, incluindo «Concursos até 30 km», «Os 2 prazos mais urgentes», «Compara a Escola e o Pavilhão», «Abre o mercado de Pombal» e «Limpa os filtros»

  Cenário: Depois do primeiro pedido, os pedidos sugeridos deixam de aparecer
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana envia ao assistente o pedido «Concursos até 30 km»
    Então a Ana já não vê os pedidos sugeridos no painel do assistente

  Cenário: Pedir um concurso fora do raio no painel do assistente mostra o passo e a recusa com a distância e o raio
    Dado que o Prumod tem o concurso «Biblioteca Municipal de Coimbra», da entidade «Município de Coimbra», com o lote 1 em Coimbra, Coimbra, Todas
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana envia ao assistente o pedido «abre a biblioteca de Coimbra»
    Então a Ana vê no painel do assistente o passo executado antes da resposta
    E a Ana vê na resposta do assistente que «Biblioteca Municipal de Coimbra» está fora do raio de 50 km da empresa
    Mas a Ana não vê «Município de Coimbra» na resposta do assistente
