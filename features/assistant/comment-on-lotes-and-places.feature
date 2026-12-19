# language: pt
Funcionalidade: Comentar lotes e locais para preparar o contexto do assistente
  Como [utilizador](../../ROLES.md#utilizador)
  Quero deixar comentários sobre os lotes e os locais que selecionei, e ver quais têm comentários
  Para preparar o contexto do assistente sem abrir concursos e sem enviar nada

  Contexto:
    Dado que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km

  @backend
  Cenário: Um comentário refere os lotes escolhidos, guarda a hora e não copia os dados dos lotes
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    Quando a Ana guarda um comentário sobre o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo» com o texto «Estas interessam, mas a equipa está ocupada até dezembro»
    Então a Ana tem 1 comentário por enviar
    E o comentário refere o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo» pelo identificador
    E o comentário guarda a hora de 02/12/2026 às 10:00
    E o comentário não guarda os dados dos lotes, só as referências a eles
    E o modelo do assistente não é chamado

  @backend
  Cenário: Dois comentários com o mesmo texto sobre a mesma seleção são dois comentários
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    Quando a Ana guarda o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes» duas vezes
    Então a Ana tem 2 comentários por enviar

  @backend
  Cenário: Os comentários de uma pessoa não aparecem a outra pessoa da mesma empresa
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes»
    E que o Bruno tem acesso aprovado à mesma empresa
    Quando o Bruno consulta os seus comentários e as marcas dos lotes
    Então o Bruno não tem comentários
    E o lote 1 de «Escola Básica de Marrazes» não tem marca de comentado para o Bruno

  @backend
  Esquema do Cenário: Editar ou apagar um comentário de outra pessoa responde como se não existisse
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes»
    E que o Bruno tem acesso aprovado à mesma empresa
    Quando o Bruno tenta <ação> o comentário da Ana
    Então o servidor responde com o código 404
    E o comentário da Ana continua com o texto «Vale a pena ver»

    Exemplos:
      | ação   |
      | editar |
      | apagar |

  @backend
  Cenário: Editar um comentário por enviar troca o texto e mantém os lotes e a hora de criação
    Dado que são 10:00 de 02/12/2026, hora de Lisboa
    E que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana guardou às 10:00 o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo»
    E que são 10:15 de 02/12/2026, hora de Lisboa
    Quando a Ana edita o comentário para «Esta interessa, mas só depois de dezembro»
    Então o comentário tem o texto «Esta interessa, mas só depois de dezembro»
    E o comentário continua a referir o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo»
    E a hora de criação do comentário mantém-se em 02/12/2026 às 10:00

  @backend
  Cenário: Um comentário com mais de 2 000 caracteres é recusado
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    Quando a Ana tenta guardar um comentário com 2 001 caracteres sobre o lote 1 de «Escola Básica de Marrazes»
    Então o pedido é recusado com o motivo «invalidInput»
    E a Ana não tem comentários por enviar

  Cenário: «Comentar» na barra de seleção abre a caixa do comentário com «Cancelar» e «Guardar»
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E a Ana clicou no lote 1 de «Escola Básica de Marrazes»
    E a Ana faz Ctrl+clique no lote 1 de «Pavilhão Desportivo»
    Quando a Ana clica em «Comentar» na barra de seleção
    Então a Ana vê a caixa do comentário com um campo de texto, «Cancelar» e «Guardar»
    E a caixa do comentário refere os dois lotes selecionados

  Cenário: Guardar um comentário põe-no no contexto por enviar e marca os lotes comentados
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana abriu a caixa do comentário sobre o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo»
    Quando a Ana escreve «Estas interessam, mas a equipa está ocupada até dezembro» e clica em «Guardar»
    Então o contexto por enviar mostra o comentário com o texto «Estas interessam, mas a equipa está ocupada até dezembro»
    E o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo» mostram a marca de comentado

  Cenário: Só com o teclado, a Ana seleciona um lote, comenta-o e guarda o comentário
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana expandiu todos os grupos
    E o foco está na tabela de lotes
    Quando a Ana, só com o teclado, seleciona o lote 1 de «Escola Básica de Marrazes», abre «Comentar», escreve «Ver com a equipa» e guarda
    Então o contexto por enviar mostra o comentário com o texto «Ver com a equipa»
    E o lote 1 de «Escola Básica de Marrazes» mostra a marca de comentado

  Cenário: Comentar um local selecionado marca o local na árvore de locais
    Dado que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:
      | concurso                  |
      | Escola Básica de Marrazes |
      | Pavilhão Desportivo       |
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E a Ana marcou o concelho de Leiria na seleção de locais
    Quando a Ana clica em «Comentar» na barra da seleção de locais e guarda o comentário «Serve para a zona de Leiria»
    Então a árvore de locais marca o concelho de Leiria como comentado
    E o contexto por enviar mostra o comentário com o texto «Serve para a zona de Leiria»

  Cenário: Apagar um comentário com texto pede confirmação, e «Cancelar» mantém o comentário
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem o comentário «Estas interessam, mas a equipa está ocupada até dezembro» sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana escolhe «Apagar» no menu «…» do comentário
    Então a Ana vê «Tem a certeza?» com a mensagem «Vai apagar o comentário sobre Escola Básica de Marrazes. Nada disto foi enviado.» e os botões «Cancelar» e «Apagar»
    Quando a Ana clica em «Cancelar»
    Então o comentário continua no contexto por enviar

  Cenário: Apagar um comentário com texto, depois de confirmar, remove o comentário e a marca do lote
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem o comentário «Estas interessam, mas a equipa está ocupada até dezembro» sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana escolhe «Apagar» no menu «…» do comentário e clica em «Apagar» na confirmação
    Então o contexto por enviar não tem nenhum comentário
    E o lote 1 de «Escola Básica de Marrazes» não mostra a marca de comentado

  Cenário: Apagar uma citação sem texto não pede confirmação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana guardou uma citação sem texto sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana escolhe «Apagar» no menu «…» do comentário
    Então o contexto por enviar não tem nenhuma citação
    E não aparece nenhum pedido de confirmação
    E o lote 1 de «Escola Básica de Marrazes» não mostra a marca de comentado

  Cenário: «Limpar tudo» pede confirmação quando algum comentário tem texto
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana clica em «Limpar tudo» no contexto por enviar
    Então a Ana vê «Tem a certeza?» com os botões «Cancelar» e «Limpar tudo»
    Quando a Ana clica em «Cancelar»
    Então o contexto por enviar mantém o comentário «Vale a pena ver»
    Quando a Ana clica em «Limpar tudo» no contexto por enviar e clica em «Limpar tudo» na confirmação
    Então o contexto por enviar não tem nenhum comentário
    E o lote 1 de «Escola Básica de Marrazes» não mostra a marca de comentado

  Cenário: «Limpar tudo» sem nenhum comentário com texto limpa logo sem pedir confirmação
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana guardou uma citação sem texto sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana clica em «Limpar tudo» no contexto por enviar
    Então o contexto por enviar não tem nenhuma citação
    E não aparece nenhum pedido de confirmação

  Cenário: Editar um comentário por enviar pelo menu «…»
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana escolhe «Editar» no menu «…» do comentário, escreve «Esta interessa mais que a outra» e clica em «Guardar»
    Então o contexto por enviar mostra o comentário com o texto «Esta interessa mais que a outra»

  Cenário: Os comentários por enviar mantêm-se ao recarregar a página
    Dado que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa
    E que a Ana tem o e-mail verificado "ana@exemplo.test" e o acesso aprovado
    E a Ana tem sessão iniciada
    E a Ana abriu a descoberta
    E que a Ana tem o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes»
    Quando a Ana recarrega a página
    Então o contexto por enviar mostra o comentário com o texto «Vale a pena ver»
    E o lote 1 de «Escola Básica de Marrazes» mostra a marca de comentado
