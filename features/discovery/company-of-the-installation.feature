# language: pt
@backend
Funcionalidade: A empresa da instalação
  Como [administrador](../../ROLES.md#administrador)
  Quero que a instalação tenha uma só empresa, criada a partir da configuração
  Para que a pesquisa parta sempre da localização da empresa e nenhuma instalação sirva pedidos sem empresa

  Cenário: A instalação cria a empresa a partir da configuração, com o raio por omissão e sem alvará
    Dado que a instalação não tem empresa
    E que a configuração da instalação diz:
      | nome        | Prumod de teste |
      | morada      | Rua de teste, 1 |
      | localização | Leiria          |
      | latitude    | 39,7436         |
      | longitude   | -8,8071         |
    Quando a instalação cria a empresa
    Então a instalação tem a empresa «Prumod de teste» em «Leiria» com o raio de pesquisa de 50 km e sem alvará

  Cenário: Criar a empresa outra vez não a duplica nem a altera
    Dado que a instalação tem a empresa «Prumod de teste» em «Leiria» com o raio de pesquisa de 30 km
    E que a configuração da instalação diz:
      | nome        | Outra empresa   |
      | morada      | Rua de teste, 2 |
      | localização | Coimbra         |
      | latitude    | 40,2033         |
      | longitude   | -8,4103         |
    Quando a instalação cria a empresa
    Então a instalação tem uma só empresa
    E a empresa é «Prumod de teste» em «Leiria» com o raio de pesquisa de 30 km

  Esquema do Cenário: A aplicação só fica pronta quando a instalação tem uma empresa
    Dado que a instalação <empresa>
    Quando se verifica se a aplicação está pronta
    Então a aplicação <resultado>

    Exemplos:
      | empresa                                     | resultado       |
      | tem a empresa «Prumod de teste» em «Leiria» | está pronta     |
      | não tem empresa                             | não está pronta |
