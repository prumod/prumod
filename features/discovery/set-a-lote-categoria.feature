# language: pt
Funcionalidade: Definir ou repor a categoria de um lote para a própria empresa
  Como [utilizador](../../ROLES.md#utilizador)
  Quero escolher a categoria de um lote para a minha empresa, ou repor a categoria do CPV
  Para que a lista, os filtros e a consulta mostrem a categoria que a minha empresa usa, sem mudar o anúncio nem a lista de outras empresas

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Definir uma categoria à mão faz a empresa ver essa categoria, marcada como manual
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o lote 1 tem o CPV 45453000, cuja categoria do CPV é «Por classificar»
    Quando a Ana define a categoria do lote 1 de «Escola Básica de Marrazes» como «1.ª Edifícios e património construído»
    Então o lote 1 de «Escola Básica de Marrazes» mostra a categoria «1.ª Edifícios e património construído» com origem «manual»

  @backend
  Cenário: Definir a mesma categoria que o CPV continua a contar como escolha manual
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «1.ª Edifícios e património construído»
    Quando a Ana define a categoria do lote 1 de «Escola Básica de Marrazes» como «1.ª Edifícios e património construído»
    Então o lote 1 de «Escola Básica de Marrazes» mostra a categoria «1.ª Edifícios e património construído» com origem «manual»

  @backend
  Cenário: Repor a categoria do CPV retira a escolha manual e não volta à escolha anterior
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a Ana definiu a categoria do lote 1 como «1.ª Edifícios e património construído» e depois como «5.ª Outros trabalhos»
    Quando a Ana repõe a categoria do CPV do lote 1 de «Escola Básica de Marrazes»
    Então o lote 1 de «Escola Básica de Marrazes» mostra a categoria «Por classificar» com origem «CPV»

  @backend
  Cenário: Uma nova tabela do CPV recalcula a categoria do CPV, mas não muda a categoria manual
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a Ana definiu a categoria do lote 1 como «1.ª Edifícios e património construído»
    E que a tabela do CPV passa a dar «5.ª Outros trabalhos» ao CPV do lote 1
    Quando a recolha seguinte recalcula as categorias do CPV
    Então o lote 1 de «Escola Básica de Marrazes» mostra a categoria «1.ª Edifícios e património construído» com origem «manual»
    Quando a Ana repõe a categoria do CPV do lote 1 de «Escola Básica de Marrazes»
    Então o lote 1 de «Escola Básica de Marrazes» mostra a categoria «5.ª Outros trabalhos» com origem «CPV»

  @backend
  Cenário: A categoria escolhida por uma empresa não muda a lista de outra empresa
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a empresa «Construções do Lis» fica em Leiria, tem o raio de pesquisa de 50 km e também tem o lote 1 na sua lista
    Quando a Ana define a categoria do lote 1 de «Escola Básica de Marrazes» como «1.ª Edifícios e património construído»
    Então a lista de «Construções do Lis» mostra o lote 1 com a categoria «Por classificar» e origem «CPV»

  @backend
  Cenário: Definir a categoria de um lote fora do raio é recusado antes de ler a categoria antiga
    Dado que o Prumod tem o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas
    E que a empresa tem o raio de pesquisa de 10 km
    Quando a Ana define a categoria do lote 1 de «Requalificação do Moinho» como «3.ª Obras hidráulicas»
    Então a alteração é recusada com o motivo «outsideRadius»
    E a categoria do lote 1 de «Requalificação do Moinho» não muda

  @backend
  Cenário: A alteração de categoria guarda a categoria anterior, a nova e a origem de cada uma
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    Quando a Ana define a categoria do lote 1 de «Escola Básica de Marrazes» como «1.ª Edifícios e património construído»
    Então a alteração guarda a categoria «Por classificar», com origem «CPV», como anterior e «1.ª Edifícios e património construído», com origem «manual», como nova

  Cenário: A Ana define a categoria de um lote entre todas as categorias do anexo I e vê a origem «manual»
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana abre o editor da categoria do lote 1 de «Escola Básica de Marrazes»
    Então o editor oferece as 5 categorias do anexo I e nenhuma subcategoria
    Quando a Ana define a categoria do lote 1 de «Escola Básica de Marrazes» como «1.ª Edifícios e património construído»
    Então o lote 1 de «Escola Básica de Marrazes» mostra a categoria «1.ª Edifícios e património construído» com origem «manual»

  Cenário: O botão «Repor categoria do CPV» aparece só com a categoria manual e repõe sem pedir confirmação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a empresa definiu a categoria do lote 1 como «1.ª Edifícios e património construído»
    Então a Ana vê o botão «Repor categoria do CPV» na categoria do lote 1
    Quando a Ana carrega em «Repor categoria do CPV» na categoria do lote 1
    Então o lote 1 de «Escola Básica de Marrazes» mostra a categoria «Por classificar» com origem «CPV»
    E não aparece nenhum pedido de confirmação
    E a Ana não vê o botão «Repor categoria do CPV» no lote 1

  Cenário: Repor a categoria do CPV que outra pessoa da empresa já repôs mostra o motivo da recusa
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a empresa definiu a categoria do lote 1 como «1.ª Edifícios e património construído»
    E que outra pessoa da empresa repôs entretanto a categoria do CPV do lote 1
    Quando a Ana carrega em «Repor categoria do CPV» na categoria do lote 1
    Então a Ana vê o aviso «O lote não tem categoria manual para repor.»

  Cenário: Um lote com a categoria do CPV não mostra o botão «Repor categoria do CPV»
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    Quando a Ana abre o concurso «Escola Básica de Marrazes»
    Então a Ana não vê o botão «Repor categoria do CPV» no lote 1

  Cenário: A categoria manual muda a tabela, o filtro por categoria e a consulta da empresa
    Dado que a empresa tem o alvará:
      | subcategoria | classe |
      | 1.1          | 5      |
    E que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a categoria do CPV do lote 1 é «Por classificar»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    Quando a Ana define a categoria do lote 1 de «Escola Básica de Marrazes» como «1.ª Edifícios e património construído»
    Então a tabela lista o lote 1 do concurso «Escola Básica de Marrazes» com a categoria «1.ª Edifícios e património construído»
    Quando a Ana filtra os lotes por:
      | filtro    | valor                                 |
      | categoria | 1.ª Edifícios e património construído |
    Então a tabela lista o lote 1 do concurso «Escola Básica de Marrazes»
    Quando a Ana abre o concurso «Escola Básica de Marrazes»
    Então a linha do lote 1 do concurso «Escola Básica de Marrazes» mostra a categoria «1.ª Edifícios e património construído» com origem «manual»
