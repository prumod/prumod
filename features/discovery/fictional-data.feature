# language: pt
@backend
Funcionalidade: Dados fictícios só no desenvolvimento local e na demonstração
  Como [administrador](../../ROLES.md#administrador)
  Quero que os concursos inventados só entrem na base de dados local e na da demonstração
  Para que testing e produção nunca misturem concursos inventados com os reais nem com pessoas reais

  Esquema do Cenário: Os dados fictícios só vão para a base de dados local ou para a da demonstração
    Quando se pede para gravar os dados fictícios na base de dados «<base de dados>» em «<anfitrião>»
    Então <resultado>

    Exemplos:
      | anfitrião                                 | base de dados | resultado                                          |
      | db.localtest.me                           | neondb        | os dados vão para a base de dados local            |
      | ep-demo-pooler.eu-central-1.aws.neon.tech | prumod_demo   | os dados vão para a base de dados da demonstração  |
      | ep-real-pooler.eu-central-1.aws.neon.tech | neondb        | o pedido é recusado antes de ligar à base de dados |
      | ep-real-pooler.eu-central-1.aws.neon.tech | prumod_demo2  | o pedido é recusado antes de ligar à base de dados |

  Cenário: A demonstração recebe os dados fictícios, e recebê-los outra vez não duplica nada
    Dado que a base de dados da demonstração só tem o convidado só de leitura
    Quando a demonstração grava os dados fictícios duas vezes
    Então a base de dados tem cada concurso fictício uma vez

  Esquema do Cenário: Uma base de dados com dados reais não recebe os dados fictícios
    Dado que a base de dados tem <dado real>
    Quando a demonstração grava os dados fictícios
    Então a gravação é recusada
    E a base de dados não tem nenhum concurso fictício

    Exemplos:
      | dado real                                     |
      | uma pessoa que entrou com Google              |
      | um concurso recolhido do Diário da República  |
