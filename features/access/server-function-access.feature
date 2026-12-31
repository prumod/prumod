# language: pt
Funcionalidade: Matriz de acesso das funções do servidor

  @backend
  Cenário: Uma pessoa anónima é avaliada em todas as funções do servidor
    Dado que a matriz está preparada
    Quando a pessoa anónima chama todas as funções
    Então a matriz recusa ou permite cada função conforme declarado

  @backend
  Cenário: Uma pessoa pendente é avaliada em todas as funções do servidor
    Dado que a matriz está preparada
    Quando a pessoa pendente chama todas as funções
    Então a matriz recusa ou permite cada função conforme declarado

  @backend
  Cenário: Uma pessoa revogada é avaliada em todas as funções do servidor
    Dado que a matriz está preparada
    Quando a pessoa revogada chama todas as funções
    Então a matriz recusa ou permite cada função conforme declarado

  @backend
  Cenário: Uma pessoa aprovada sem administração é avaliada em todas as funções do servidor
    Dado que a matriz está preparada
    Quando a pessoa aprovada sem administração chama todas as funções
    Então a matriz recusa ou permite cada função conforme declarado

  @backend
  Cenário: Uma pessoa administradora é avaliada em todas as funções do servidor
    Dado que a matriz está preparada
    Quando a pessoa administradora chama todas as funções
    Então a matriz recusa ou permite cada função conforme declarado

  @backend
  Cenário: Uma pessoa não consegue usar identificadores privados de outra pessoa, mesmo como administradora
    Dado que a matriz está preparada
    Quando outra pessoa chama as funções com identificadores privados da pessoa A
    Então cada tentativa é recusada sem revelar se o identificador existe

  @backend
  Cenário: Uma origem estrangeira não escreve e as rotas públicas mantêm a superfície
    Dado que a matriz está preparada
    Quando a origem estrangeira chama as escritas
    Então as rotas respondem conforme o contrato

  @backend
  Cenário: Num estágio só de leitura, a matriz recusa as escritas exceto a permissão explícita de demonstração
    Dado que o estágio só de leitura está preparado
    Quando o convidado chama todas as funções da matriz
    Então as leituras e o assistente de demonstração são permitidos e as restantes escritas são recusadas
