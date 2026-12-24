# language: pt
Funcionalidade: Carregamento sem saltos
  Como [utilizador](../../ROLES.md#utilizador)
  Quero que a página já tenha a forma final enquanto os dados não chegam
  Para não perder o sítio onde estava a ler nem clicar no que não queria

  Contexto:
    Dado que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km
    E que o Prumod tem os lotes:
      | concurso                                    | lote | distrito | concelho | freguesia                                 |
      | Requalificação da Escola Básica de Marrazes | 1    | Leiria   | Leiria   | União das freguesias de Marrazes e Barosa |
      | Mercado Municipal de Pombal                 | 1    | Leiria   | Pombal   | Todas                                     |

  Cenário: Os lotes chegam sem mover a página
    Dado que a Ana já abriu a descoberta neste dispositivo
    Quando a Ana abre a descoberta com os dados ainda por chegar
    E os dados chegam
    Então nada na página da Ana mudou de lugar

  Cenário: O perfil da empresa chega sem mover a página
    Quando a Ana abre o perfil da empresa com os dados ainda por chegar
    E os dados chegam
    Então nada na página da Ana mudou de lugar
