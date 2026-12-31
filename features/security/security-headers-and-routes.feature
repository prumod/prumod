# language: pt
Funcionalidade: Cabeçalhos de segurança e superfície privada de rotas HTTP

  @backend
  Cenário: Todas as respostas da aplicação enviam os cabeçalhos de segurança em vigor
    Dado que a aplicação web está em execução
    Quando se pedem as rotas representativas da aplicação
    Então cada resposta inclui uma Content-Security-Policy em vigor com frame-ancestors
    E cada resposta inclui Strict-Transport-Security, X-Content-Type-Options e Referrer-Policy

  @backend
  Cenário: Apenas as quatro rotas de autenticação e a configuração de analítica são públicas
    Dado que a aplicação web está em execução
    Quando se verificam as rotas públicas permitidas
    Então as quatro rotas de autenticação e analytics-config respondem sem 404
    E outras rotas de autenticação e caminhos /api/ desconhecidos respondem com 404
