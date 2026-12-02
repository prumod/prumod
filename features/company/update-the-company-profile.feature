# language: pt
Funcionalidade: Alterar o perfil da empresa
  Como [utilizador](../../ROLES.md#utilizador)
  Quero alterar num só formulário o nome, a morada, o alvará e o raio de pesquisa da empresa
  Para ajustar a pesquisa quando a empresa muda, mantendo a localização fixada na instalação

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Alterar nome, morada, alvará e raio guarda o perfil e regista uma alteração por campo
    Dado que a empresa tem a morada «Rua de teste, 1» e sem alvará
    Quando a Ana atualiza o perfil da empresa com:
      | campo  | valor                      |
      | nome   | Construções Leiria, Lda.   |
      | morada | Av. Marquês de Pombal, 12  |
      | raio   | 30                         |
      | alvará | 1.1:5, 2.1:3               |
    Então a empresa passa a ter:
      | campo       | valor                     |
      | nome        | Construções Leiria, Lda.  |
      | morada      | Av. Marquês de Pombal, 12 |
      | localização | Leiria                    |
      | raio        | 30                        |
      | alvará      | 1.1:5, 2.1:3              |
    E são registadas 4 alterações de dados nos campos «name», «morada», «radiusKm» e «alvara»

  @backend
  Cenário: Alterar apenas o raio mantém os restantes campos e regista uma única alteração
    Dado que a empresa tem a morada «Rua de teste, 1» e o alvará «1.1:5»
    Quando a Ana atualiza apenas o raio da empresa para 25 km
    Então a empresa passa a ter:
      | campo       | valor           |
      | nome        | Prumod de teste |
      | morada      | Rua de teste, 1 |
      | localização | Leiria          |
      | raio        | 25              |
      | alvará      | 1.1:5           |
    E é registada 1 alteração de dados no campo «radiusKm» de 50 para 25

  @backend
  Cenário: Um pedido sem alterações é recusado sem gravar
    Quando a Ana atualiza apenas o raio da empresa para 50 km
    Então a atualização do perfil é recusada com o motivo «nothingToChange»
    E não é registada nenhuma alteração de dados

  @backend
  Esquema do Cenário: Um raio fora de 1 a 200 km ou não inteiro é recusado
    Quando a Ana tenta atualizar o raio da empresa para «<raio>»
    Então a atualização do perfil é recusada com o motivo «invalidInput»
    E o raio da empresa continua a ser 50 km

    Exemplos:
      | raio |
      | 0    |
      | 201  |
      | 25.5 |
      | -5   |

  @backend
  Esquema do Cenário: Um nome ou morada vazios são recusados
    Quando a Ana tenta atualizar o campo «<campo>» da empresa para «   »
    Então a atualização do perfil é recusada com o motivo «invalidInput»
    E o nome da empresa continua a ser «Prumod de teste»

    Exemplos:
      | campo  |
      | nome   |
      | morada |

  @backend
  Esquema do Cenário: Um alvará inválido é recusado sem alterar o perfil
    Dado que a empresa tem a morada «Rua de teste, 1» e o alvará «1.1:5»
    Quando a Ana tenta atualizar o alvará da empresa para «<alvará>»
    Então a atualização do perfil é recusada com o motivo «invalidInput»
    E o alvará da empresa continua a ser «1.1:5»

    Exemplos:
      | alvará       |
      | 9.9:1        |
      | 1.1:10       |
      | 1.1:1, 1.1:2 |

  @backend
  Cenário: Alterar o perfil de uma empresa não altera o de outra empresa
    Dado que existe outra empresa «Obras do Sul» em Faro com o raio de pesquisa de 40 km
    Quando a Ana atualiza apenas o raio da empresa para 20 km
    Então o raio da empresa continua a ser 20 km
    Mas a empresa «Obras do Sul» mantém o raio de pesquisa de 40 km

  @backend
  Cenário: Alterar um campo a partir de uma leitura anterior não desfaz alterações noutros campos
    Dado que a empresa tem a morada «Rua de teste, 1» e o alvará «1.1:5»
    Quando a Ana atualiza o raio da empresa para 80 km e o alvará para «2.1:3»
    E o Bruno atualiza apenas o nome da empresa para «Construções Leiria, Lda.» a partir do perfil anterior
    Então a empresa passa a ter:
      | campo       | valor                    |
      | nome        | Construções Leiria, Lda. |
      | morada      | Rua de teste, 1          |
      | localização | Leiria                   |
      | raio        | 80                       |
      | alvará      | 2.1:3                    |

  @backend
  Cenário: A ação de atualização do perfil está registada no catálogo como ação de dados
    Quando o catálogo de ações executa «updateCompanyProfile» com o raio 35
    Então a ação do catálogo tem o tipo «data» e o resultado «applied»
    E o raio da empresa continua a ser 35 km

  Cenário: O formulário mostra o perfil atual e mantém a localização fora de edição
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
      | 2.1          | 3      |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre o perfil da empresa
    Então a Ana vê no formulário do perfil:
      | campo  | valor           |
      | nome   | Prumod de teste |
      | morada | Rua de teste, 1 |
      | raio   | 50              |
    E a Ana vê a localização fixa «Leiria» sem campo editável para a localização

  Cenário: Alterar o perfil no formulário aplica logo o novo raio na descoberta
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana guarda o perfil da empresa no formulário com:
      | campo  | valor                     |
      | nome   | Construções Leiria        |
      | morada | Av. Heróis de Angola, 10  |
      | raio   | 20                        |
      | alvará | 1.1:5, 2.1:3              |
    Então ao voltar à descoberta a Ana vê no cabeçalho da descoberta:
      | nome        | Construções Leiria                       |
      | localização | Leiria                                   |
      | raio        | 20 km                                    |
      | alvará      | 2 subcategorias nas categorias 1.ª e 2.ª |
    E a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1
    Mas a Ana não vê o concurso «Mercado Municipal de Pombal»

  Cenário: Aumentar o raio mostra concursos já recolhidos que estavam fora do raio anterior
    Dado que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Biblioteca Municipal de Coimbra             | 1    | Coimbra  | Coimbra  | Todas                                     |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana guarda o perfil da empresa no formulário com:
      | campo | valor |
      | raio  | 80    |
    Então ao voltar à descoberta a Ana vê o concurso «Biblioteca Municipal de Coimbra» com o lote 1
    E a Ana vê o concurso «Requalificação da Escola Básica de Marrazes» com o lote 1

  Cenário: Sem sessão iniciada, o servidor recusa alterar o perfil da empresa
    Dado que a Ana não tem sessão iniciada
    Quando a Ana envia uma alteração de perfil da empresa ao servidor
    Então o servidor recusa o pedido com o código 401
    E o raio guardado da empresa continua a ser 50 km

  Esquema do Cenário: Sem o acesso aprovado, o servidor recusa alterar o perfil da empresa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso <acesso>
    E a Ana tem sessão iniciada
    Quando a Ana envia uma alteração de perfil da empresa ao servidor
    Então o servidor recusa o pedido com o código 403
    E o raio guardado da empresa continua a ser 50 km

    Exemplos:
      | acesso   |
      | pendente |
      | revogado |

  Cenário: O servidor recusa uma alteração de perfil com origem externa
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana envia uma alteração de perfil da empresa ao servidor com origem externa
    Então o servidor recusa o pedido com o código 403
    E o raio guardado da empresa continua a ser 50 km
