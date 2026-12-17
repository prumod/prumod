# language: pt
Funcionalidade: Estágio só de leitura
  Como [utilizador](../../ROLES.md#utilizador) que experimenta a aplicação em testing.prumod.eu ou em demo.prumod.eu
  Quero entrar como convidado só para ler, sem conta Google
  Para ver os concursos sem que esses estágios guardem os dados de uma pessoa real nem mudem

  @backend
  Cenário: Num estágio só de leitura, o convidado entra só para ler
    Dado que a aplicação corre num estágio só de leitura
    Quando se entra como convidado só de leitura
    Então o convidado tem sessão iniciada
    E o acesso do convidado é «aprovado» e sem ser administrador
    E a sessão do convidado não guarda o endereço IP nem o navegador

  @backend
  Cenário: Num estágio só de leitura, convidados que entram ao mesmo tempo pela primeira vez entram todos
    Dado que a aplicação corre num estágio só de leitura
    Quando vários convidados entram ao mesmo tempo pela primeira vez
    Então cada convidado tem sessão iniciada
    E existe um só convidado só de leitura

  @backend
  Cenário: Num estágio só de leitura, uma sessão que não é do convidado conta como sem sessão
    Dado que a aplicação corre num estágio só de leitura
    E que a Ana, administradora, tem uma sessão de antes de o estágio ser só de leitura
    Quando a Ana abre a aplicação com essa sessão
    Então a Ana não tem sessão iniciada
    E os pedidos do seu acesso e da lista de pessoas são recusados por falta de sessão

  @backend
  Cenário: Num estágio só de leitura, ver o próprio acesso não cria nenhum acesso
    Dado que a aplicação corre num estágio só de leitura
    E que o convidado só de leitura tem sessão iniciada
    E que o acesso do convidado desapareceu
    Quando o convidado pede o seu acesso
    Então o convidado aparece «pendente»
    E nenhum acesso é criado

  @backend
  Cenário: Num estágio só de leitura, ninguém entra como convidado administrador
    Dado que a aplicação corre num estágio só de leitura
    Quando se pede para entrar como convidado administrador
    Então o pedido é recusado como inexistente
    E ninguém tem sessão iniciada

  @backend
  Cenário: Num estágio só de leitura, ninguém entra com Google
    Dado que a aplicação corre num estágio só de leitura
    Quando a Ana pede para entrar com Google
    Então o pedido é recusado
    E ninguém tem sessão iniciada

  @backend
  Cenário: Num estágio só de leitura, o regresso do Google é recusado sem mexer em nada
    Dado que a aplicação corre num estágio só de leitura
    E que a Ana tem uma entrada com Google por concluir
    Quando o Google devolve a Ana à aplicação
    Então o pedido é recusado como inexistente
    E a entrada com Google por concluir fica como estava

  @backend
  Cenário: Num estágio só de leitura, a aplicação recusa todas as escritas
    Dado que a aplicação corre num estágio só de leitura
    E que o convidado só de leitura tem sessão iniciada
    Quando o convidado pede cada escrita da aplicação, o assistente incluído
    Então cada pedido é recusado porque a instalação é só de leitura
    E a empresa, os acessos, as categorias e o assistente ficam como estavam

  Cenário: Em testing, o convidado vê os concursos sem o assistente
    Dado que a aplicação corre em testing com os concursos fictícios
    Quando o convidado escolhe «Entrar como convidado (só leitura)»
    Então o convidado vê os lotes dentro do raio sem «Alterar» a categoria
    E não vê o assistente
    E o perfil da empresa mostra os dados sem «Guardar perfil»

  Cenário: Em demo, o assistente consulta os concursos sem guardar a conversa
    Dado que a aplicação corre em demo com os concursos fictícios
    Quando o convidado escolhe «Entrar como convidado (só leitura)»
    Então o convidado vê os lotes dentro do raio sem «Alterar» a categoria
    Quando o convidado escolhe «Concursos até 30 km» no assistente
    Então o assistente devolve os concursos da pesquisa no servidor
    E a conversa não aparece noutro separador
    E o convidado pode alterar a vista e limpar a conversa
    E o assistente não altera a empresa nem guarda dados do convidado
    E o perfil da empresa mostra os dados sem «Guardar perfil»
