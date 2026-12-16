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
  Cenário: Num estágio só de leitura, a aplicação recusa todas as escritas
    Dado que a aplicação corre num estágio só de leitura
    E que o convidado só de leitura tem sessão iniciada
    Quando o convidado pede cada escrita da aplicação, o assistente incluído
    Então cada pedido é recusado porque a instalação é só de leitura
    E a empresa, os acessos, as categorias e o assistente ficam como estavam

  Cenário: Num estágio só de leitura, o convidado vê os concursos sem nada que escreva
    Dado que a aplicação corre num estágio só de leitura, com os concursos fictícios
    Quando o convidado escolhe «Entrar como convidado (só leitura)»
    Então o convidado vê os lotes dentro do raio, sem o assistente e sem «Alterar» a categoria
    E o perfil da empresa mostra os dados sem «Guardar perfil»
