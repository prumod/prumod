# language: pt
@backend
Funcionalidade: Entrar como convidado
  Como [utilizador](../../ROLES.md#utilizador) que desenvolve a aplicação no seu computador
  Quero entrar como convidado, administrador ou utilizador, sem Google
  Para experimentar a aplicação com cada nível de acesso sem conta Google nem internet

  Esquema do Cenário: No desenvolvimento local, o convidado entra com o acesso que escolheu
    Dado que a aplicação corre no desenvolvimento local
    Quando se entra como convidado <acesso>
    Então o convidado tem sessão iniciada
    E o acesso do convidado é «aprovado» e <papel>

    Exemplos:
      | acesso        | papel                   |
      | administrador | de administrador        |
      | utilizador    | sem ser administrador   |

  Cenário: O convidado administrador passa a ser o administrador, e o anterior continua aprovado
    Dado que a aplicação corre no desenvolvimento local
    E que a Helena é a administradora, com o acesso aprovado
    Quando se entra como convidado administrador
    Então o acesso do convidado é «aprovado» e de administrador
    E o acesso da Helena é «aprovado» e sem ser administrador

  Cenário: Fora do desenvolvimento local, ninguém entra como convidado
    Dado que a aplicação corre nos testes automáticos, como nos estágios cloud fora do desenvolvimento local
    Quando se pede para entrar como convidado administrador
    Então o pedido é recusado como inexistente
    E ninguém tem sessão iniciada
