# language: pt
Funcionalidade: O assistente lê o resultado das ações sobre o que é mostrado
  Como [utilizador](../../ROLES.md#utilizador)
  Quero que o assistente indique os locais, as entidades e as categorias pelo nome, que recuse o que a minha vista não admite e que leia o resultado de cada ação sem saber o que selecionei
  Para que o que o assistente me diz sobre a tabela seja certo e o que escolhi na tabela fique só comigo

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: O assistente filtra por locais pelo nome, sem precisar do código
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    Quando o assistente filtra a tabela por locais através de «filterByPlaces» com o nome «Marrazes e Barosa»
    Então o passo «filterByPlaces» termina com o resultado «applied»
    E a vista devolvida filtra pelo local «freguesia de Marrazes e Barosa»

  @backend
  Cenário: O assistente recusa um local fora do raio
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando o assistente filtra a tabela por locais através de «filterByPlaces» com «concelho de Coimbra»
    Então o passo «filterByPlaces» é recusado com o motivo «outsideRadius»
    E a vista devolvida não filtra por locais

  @backend
  Cenário: O assistente recusa um local que não existe
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando o assistente filtra a tabela por locais através de «filterByPlaces» com «concelho de Atlântida»
    Então o passo «filterByPlaces» é recusado com o motivo «invalidInput»
    E a vista devolvida não filtra por locais

  @backend
  Cenário: O assistente recusa um código de local malformado, mesmo que comece por um código que existe
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando o assistente filtra a tabela por locais através de «filterByPlaces» com o código «1009:bogus»
    Então o passo «filterByPlaces» é recusado com o motivo «invalidInput»
    E a vista devolvida não filtra por locais

  @backend
  Cenário: O assistente retira o filtro de locais com uma lista vazia
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos:
      | concurso                    | distrito | concelho | freguesia                                 |
      | Escola Básica de Marrazes   | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal | Leiria   | Pombal   | Todas                                     |
    E que a vista atual filtra pelo local «concelho de Pombal»
    Quando o assistente retira o filtro de locais através de «filterByPlaces»
    Então o passo «filterByPlaces» termina com o resultado «applied»
    E a vista devolvida não filtra por locais
    E a tabela da vista devolvida lista os concursos por esta ordem:
      | concurso                    |
      | Escola Básica de Marrazes   |
      | Mercado Municipal de Pombal |

  @backend
  Cenário: O assistente recusa uma entidade adjudicante que o nome não distingue
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  | entidade adjudicante |
      | Escola Básica de Marrazes | Município de Leiria  |
      | Pavilhão Desportivo       | Município de Pombal  |
    Quando o assistente filtra a tabela por «setFilters» com a entidade adjudicante «Município»
    Então o passo «setFilters» é recusado com o motivo «ambiguous»
    E a vista devolvida não filtra por nenhuma entidade adjudicante

  @backend
  Cenário: O que a pessoa selecionou não chega ao modelo nos resultados das ações
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a seleção de lotes atual tem «Escola Básica de Marrazes»
    E que a seleção de locais atual tem «concelho de Pombal»
    Quando o assistente ordena a tabela por prazo de entrega, limpa a seleção de locais e acrescenta o lote 1 de «Pavilhão Desportivo» à seleção
    Então nenhum resultado dessas ações diz que o lote 1 de «Escola Básica de Marrazes» ou o local «concelho de Pombal» estão selecionados
    E a seleção de lotes da vista devolvida tem «Escola Básica de Marrazes» e «Pavilhão Desportivo»
    E a seleção de locais da vista devolvida fica vazia

  @backend
  Cenário: O assistente retira da seleção o que a vista não lista antes de a mudar
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o Prumod tem o concurso «Biblioteca Municipal de Coimbra» com o lote 1 a 62 km da empresa
    E que a seleção de lotes atual tem «Biblioteca Municipal de Coimbra»
    E que a seleção de locais atual tem «concelho de Coimbra»
    Quando a Ana pede ao assistente «mostra o perfil da empresa»
    Então a seleção de lotes da vista devolvida fica vazia
    E a seleção de locais da vista devolvida fica vazia

  @backend
  Cenário: O assistente diz quando o intervalo de valor está invertido e não foi aplicado
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    Quando o assistente filtra a tabela por «setFilters» com o valor entre 500 000 € e 100 000 €
    Então o resultado do passo diz que o valor não foi aplicado

  @backend
  Cenário: Sem filtro de valor, o resultado das ações sobre o que é mostrado não fala do valor
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    Quando o assistente filtra a tabela por «setFilters» com a distância de 10 km, filtra por locais através de «filterByPlaces» com «concelho de Leiria», ordena por «setSort» com o prazo de entrega e limpa os filtros através de «clearFilters»
    Então nenhum passo diz que o valor mínimo supera o máximo
    E o último passo diz que a tabela lista 1 concurso com 1 lote

  @backend
  Cenário: O resultado de um filtro de distância sem efeito diz quantos concursos a tabela lista
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    Quando o assistente filtra a tabela por «setFilters» com a distância de 80 km
    Então o resultado do passo diz que a tabela lista 1 concurso com 1 lote

  @backend
  Cenário: Abrir um concurso devolve ao assistente os dados do concurso
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando o assistente abre o concurso «Mercado Municipal de Pombal» através de «openConcurso»
    Então o resultado do passo traz o lote 1 do concurso «Mercado Municipal de Pombal»

  @backend
  Cenário: Comparar lotes devolve ao assistente as linhas da comparação
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    Quando o assistente compara o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo» através de «compareLotes»
    Então o resultado do passo traz as linhas da comparação por esta ordem:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |

  @backend
  Cenário: Um pedido com uma vista forjada é recusado como pedido inválido, e não corrigido
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    Quando um cliente envia ao assistente um pedido com a vista:
      | campo         | valor                    |
      | distância     | 999999                   |
      | estado        | evil                     |
      | ordem         | hacked                   |
      | comparação    | 5000 lotes iguais        |
    Então o pedido é recusado como inválido
    E o assistente não chega a pesquisar nem a alterar nada

  Cenário: O servidor recusa com o código 400 e sem cache um pedido com uma vista forjada
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana envia ao assistente diretamente ao servidor um pedido com a distância 999999 na vista
    Então o servidor recusa o pedido com o código 400
    E a resposta do servidor não pode ficar em cache

  @backend
  Cenário: O assistente não abre um concurso que não existe
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    Quando o assistente abre um concurso com um identificador que nenhum concurso tem através de «openConcurso»
    Então o passo «openConcurso» é recusado com o motivo «notFound»
    E a vista devolvida não tem nenhum concurso aberto

  @backend
  Cenário: Alterar um filtro mantém o concurso em consulta
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas
    E que a vista atual tem aberto o concurso «Mercado Municipal de Pombal»
    Quando o assistente filtra a tabela por «setFilters» com a distância de 10 km
    Então a vista devolvida tem aberto o concurso «Mercado Municipal de Pombal»

  @backend
  Cenário: Alterar um filtro fecha a comparação aberta
    Dado que são 10:00 de 22/10/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a vista atual tem aberta a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Pavilhão Desportivo»
    Quando o assistente ordena a tabela por «setSort» com o prazo de entrega e depois filtra por «setFilters» com a distância de 10 km
    Então a vista devolvida não tem nenhuma comparação aberta
