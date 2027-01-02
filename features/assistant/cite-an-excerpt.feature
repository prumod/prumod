# language: pt
Funcionalidade: Citar um excerto de um concurso para preparar o contexto do assistente
  Como [utilizador](../../ROLES.md#utilizador)
  Quero citar um trecho dos dados de um concurso, com uma nota, na consulta do concurso
  Para perguntar ao assistente sobre esse trecho, com a origem do trecho registada

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Esquema do Cenário: Citar o campo «<campo>» guarda o excerto, a nota e a origem no anúncio atual
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio atual «1001/2026» e o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o campo «<campo>» tem o texto «<texto>»
    Quando a Ana cita o excerto «<excerto>» do campo «<campo>» com a nota «<nota>»
    Então a citação fica por enviar com o excerto «<excerto>», a nota «<nota>» e a origem «<origem>»

    Exemplos:
      | campo                | texto                                                              | excerto                  | nota                   | origem                                                                    |
      | título               | Escola Básica de Marrazes                                          | Escola Básica            | Confirmar o título     | Escola Básica de Marrazes · Anúncio 1001/2026 · título                    |
      | entidade adjudicante | Município de Leiria                                                | Município de Leiria      | Confirmar a entidade   | Escola Básica de Marrazes · Anúncio 1001/2026 · entidade adjudicante      |
      | plataforma           | AcinGov                                                            | AcinGov                  | Confirmar a plataforma | Escola Básica de Marrazes · Anúncio 1001/2026 · plataforma                |
      | texto do anúncio     | Concurso público para requalificação da cobertura da escola        | requalificação da cobertura | Confirmar o objeto  | Escola Básica de Marrazes · Anúncio 1001/2026 · texto do anúncio          |
      | obra                 | Requalificação da Escola Básica de Marrazes                        | Requalificação da Escola | Confirmar a obra       | Escola Básica de Marrazes · Anúncio 1001/2026 · lote 1 · obra             |

  @backend
  Cenário: Citar a «descrição das alterações» guarda a origem do anúncio de alteração citado
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio «1001/2026» e a alteração «2002/2026» com descrição das alterações «Prazo prorrogado em 15 dias»
    Quando a Ana cita o excerto «Prazo prorrogado em 15 dias» do campo «descrição das alterações» do anúncio «2002/2026» com a nota «Confirmar novo prazo»
    Então a citação fica por enviar com o excerto «Prazo prorrogado em 15 dias», a nota «Confirmar novo prazo» e a origem «Escola Básica de Marrazes · Anúncio 2002/2026 · descrição das alterações»

  @backend
  Cenário: Editar uma citação por enviar altera só a nota e mantém o excerto e a origem
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio atual «1001/2026» e o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem a citação «Município de Leiria» do campo «entidade adjudicante» com a nota «Confirmar a entidade» por enviar
    Quando a Ana edita a nota da citação para «Confirmar o NIF da entidade»
    Então a citação fica por enviar com o excerto «Município de Leiria», a nota «Confirmar o NIF da entidade» e a origem «Escola Básica de Marrazes · Anúncio 1001/2026 · entidade adjudicante»

  @backend
  Cenário: Uma citação aceita nota vazia e recusa excerto acima de 1 000 ou nota acima de 2 000 caracteres
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio atual «1001/2026» e o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o campo «texto do anúncio» tem um texto com 1 200 caracteres
    Quando a Ana cita o excerto «Escola» do campo «título» sem nota
    Então a citação fica por enviar com o excerto «Escola» e sem nota
    Quando a Ana tenta citar um excerto de 1 001 caracteres do campo «texto do anúncio»
    Então o passo é recusado com o motivo «invalidInput»
    Quando a Ana tenta citar o excerto «Escola» do campo «título» com uma nota de 2 001 caracteres
    Então o passo é recusado com o motivo «invalidInput»

  @backend
  Cenário: Um excerto que não está no campo é recusado e não fica nenhuma citação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o campo «entidade adjudicante» tem o texto «Município de Leiria»
    Quando a Ana cita o excerto «Município de Setúbal» do campo «entidade adjudicante» com a nota «Confirmar»
    Então o passo é recusado com o motivo «excerptNotInField»
    E a Ana não tem citações por enviar

  @backend
  Cenário: Citar um concurso fora do raio é recusado
    Dado que o Prumod tem o concurso «Biblioteca Municipal de Coimbra», a 62 km
    Quando o catálogo de ações executa «cite» sobre o concurso «Biblioteca Municipal de Coimbra», no campo «título», com o excerto «Biblioteca Municipal de Coimbra»
    Então o passo é recusado com o motivo «outsideRadius»
    E nenhuma citação fica guardada

  @backend
  Cenário: Citar a obra de um lote fora do raio é recusado, mesmo com outro lote do concurso dentro do raio
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa e o lote 2 «Biblioteca de Coimbra» em Coimbra, Coimbra, a 62 km
    Quando o catálogo de ações executa «cite» sobre o concurso «Escola Básica de Marrazes», com o lote 2, no campo «obra», com o excerto «Biblioteca de Coimbra»
    Então o passo é recusado com o motivo «outsideRadius»
    E o passo diz que o lote está fora do raio de pesquisa da empresa
    E nenhuma citação fica guardada

  @backend
  Cenário: Citar um lote que não pertence ao concurso é recusado com «notFound»
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que o Prumod tem o concurso «Pavilhão Desportivo» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    Quando o catálogo de ações executa «cite» sobre o concurso «Escola Básica de Marrazes», com o lote 1 de «Pavilhão Desportivo», no campo «obra»
    Então o passo é recusado com o motivo «notFound»
    E nenhuma citação fica guardada

  @backend
  Cenário: Uma citação é só da pessoa que a fez
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem a citação «Município de Leiria» do campo «entidade adjudicante» por enviar
    E que o Bruno tem acesso aprovado à mesma empresa
    Quando o Bruno consulta o seu contexto por enviar
    Então o Bruno não vê a citação

  Cenário: A Ana cita um texto selecionado na consulta, com uma nota
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio atual «1001/2026» e o lote 1 em Leiria, Leiria, Marrazes e Barosa, da entidade «Município de Leiria»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana abriu o concurso «Escola Básica de Marrazes»
    Quando a Ana seleciona o texto «Município de Leiria» no campo «entidade adjudicante» e cita-o com «Citar excerto» e a nota «Confirmar no anúncio de alteração»
    Então o contexto por enviar mostra a citação «Município de Leiria» com a nota «Confirmar no anúncio de alteração» e a origem «Escola Básica de Marrazes · Anúncio 1001/2026 · entidade adjudicante»

  Cenário: A Ana expande «O que foi alterado» na consulta e cita um excerto da descrição das alterações
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa e os anúncios:
      | tipo      | número    | data de publicação | motivo               | descrição das alterações | ligação                                           |
      | Anúncio   | 1001/2026 | 25/11/2026         |                      |                          | https://diariodarepublica.pt/dr/detalhe/1001-2026 |
      | Alteração | 2002/2026 | 02/12/2026         | Prorrogação do prazo | Novo prazo de entrega    | https://diariodarepublica.pt/dr/detalhe/2002-2026 |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana abriu o concurso «Escola Básica de Marrazes»
    Quando a Ana expande «O que foi alterado» na consulta
    E a Ana seleciona o texto «Novo prazo de entrega» no campo «descrição das alterações» e cita-o com «Citar excerto» e a nota «Confirmar nova data»
    Então o contexto por enviar mostra a citação «Novo prazo de entrega» com a nota «Confirmar nova data» e a origem «Escola Básica de Marrazes · Anúncio 2002/2026 · descrição das alterações»

  Cenário: Selecionar texto fora dos campos citáveis ou entre dois campos não mostra «Citar excerto»
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio atual «1001/2026» e o lote 1 em Leiria, Leiria, Marrazes e Barosa, da entidade «Município de Leiria», na plataforma «AcinGov»
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana abriu o concurso «Escola Básica de Marrazes»
    Quando a Ana seleciona texto que atravessa «entidade adjudicante» e «plataforma»
    Então a Ana não vê o botão «Citar excerto»

  Cenário: Apagar uma citação por enviar não pede confirmação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem a citação «Município de Leiria» do campo «entidade adjudicante» por enviar
    Quando a Ana escolhe «Apagar» no menu «…» da citação
    Então a citação sai do contexto por enviar
    E não aparece nenhum pedido de confirmação

  Cenário: As citações por enviar mantêm-se ao recarregar a página
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem a citação «Município de Leiria» do campo «entidade adjudicante» por enviar
    Quando a Ana recarrega a página
    Então o contexto por enviar mostra a citação «Município de Leiria»
