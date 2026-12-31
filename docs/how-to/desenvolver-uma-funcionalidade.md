# Como desenvolver uma funcionalidade

Use este guia como referência durante uma Issue pronta para implementar. O percurso começa pela Issue e termina quando a Pull Request entra em `main` e a Issue fica concluída. Não inclui publicação.

Pode fazer o trabalho com agentes no T3 ou manualmente.

## Com agentes no T3

1. Abra uma thread no `prumod` conforme [Trabalhar com agentes no T3](trabalhar-com-agentes-no-t3.md).
2. Escolha um processo em [Processos e skills](../reference/processos-e-skills.md). Para um problema por esclarecer, use **RPI**; para ecrãs novos, use **Produto ponta a ponta**.
3. Se preferir um percurso curto para uma Issue já clara:
   1. `/grill-with-docs` para fechar as dúvidas sobre o comportamento.
   2. `/atdd` para escrever o cenário em `features/`.
   3. `/hvtdd` para implementar o cenário com testes primeiro.
4. Se a alteração tocar o servidor, faça a **Revisão de arquitetura do backend** de [Processos e skills](../reference/processos-e-skills.md#revisão-de-arquitetura-do-backend).
5. Termine com o passo 5 de [Trabalhar com agentes no T3](trabalhar-com-agentes-no-t3.md#5-termine-com-uma-pull-request).

## Manualmente

Faça o trabalho no editor, no terminal e no GitHub. Pode usar o ChatGPT para esclarecer dúvidas, mas confirme as respostas no código e na documentação do projeto. Não envie credenciais, ficheiros `.env` nem dados privados.

### 1. Confirme que o projeto está configurado

Se ainda não configurou o projeto, execute o assistente na pasta do repositório.

Em Ubuntu ou Ubuntu em WSL:

```sh
bash scripts/setup-project.sh
```

Em Windows, abra o PowerShell na pasta do repositório e execute:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-project.ps1
```

O assistente instala as ferramentas em falta, incluindo o Docker, e prepara a base de dados local. No fim, indica o que ainda falta preencher em `packages/infra/.env.local`. No Windows, use Git Bash para os restantes comandos deste guia. Se a configuração falhar, siga as instruções do assistente ou peça ajuda ao sénior ou ao programador intermédio. Consulte [Como configurar o projeto](configurar-o-projeto.md) para mais detalhes sobre os pré-requisitos.

### 2. Leia a Issue

Leia a descrição, os critérios de aceitação e os comentários da Issue. Antes de alterar código, confirme que consegue responder a estas perguntas:

- Que comportamento deve mudar?
- O que deve acontecer quando a funcionalidade estiver concluída?
- Que partes estão dentro e fora do pedido?
- Como se pode verificar cada critério de aceitação?

Se faltar uma resposta ou houver interpretações possíveis, pergunte na Issue ao sénior ou ao programador intermédio. Espere pela clarificação antes de implementar. Se o pedido afetar autenticação, autorização, persistência ou outro comportamento no servidor, confirme o âmbito com essa pessoa. A aplicação full-stack fica em `apps/web/`; o código só de servidor termina em `.server.ts`, os módulos de backend estão em `apps/web/src/shared/modules/` e `apps/web/src/pages/<página>/modules/`, com autenticação, base de dados e infraestrutura nas respetivas packages. Não existe um backend Express separado.

### 3. Atualize `main` e crie uma branch

Abra um terminal na pasta do repositório e confirme que não tem alterações locais inesperadas:

```sh
git status --short
```

Se aparecerem ficheiros que não pertencem a esta tarefa, não os apague nem os inclua na branch. Peça ajuda se não souber como os separar.

Atualize a cópia local de `main`:

```sh
git switch main
git pull --ff-only origin main
```

Crie uma branch curta. Use o número da Issue no nome quando existir:

```sh
git switch -c feat/123-short-description
```

Use `fix/` para uma correção ou `chore/` para uma tarefa técnica. Substitua `123-short-description` pelos dados da Issue. Confirme a branch atual com `git status --short --branch`.

### 4. Encontre o código relacionado

A aplicação TanStack Start fica em `apps/web/`. As rotas estão em `apps/web/src/routes/`, as páginas client em `apps/web/src/pages/` e os módulos de backend (domínio, casos de uso e handlers `.controller.ts`) em `apps/web/src/shared/modules/` ou, quando só uma página os usa, em `apps/web/src/pages/<página>/modules/`. O acesso à base de dados e a infraestrutura Cloudflare estão em `packages/db/` e `packages/infra/`. Use a pesquisa do editor para encontrar o texto, componente ou rota mencionado na Issue. Leia o código relacionado e os componentes que o chamam antes de decidir onde fazer a alteração.

Mantenha a alteração limitada ao pedido. Não reformate nem reorganize ficheiros sem relação com a funcionalidade. Se a estrutura existente não for clara, peça orientação antes de introduzir um padrão novo.

### 5. Implemente e teste o comportamento

Implemente os critérios da Issue, um de cada vez. Para cada critério, identifique o resultado observável e acrescente ou atualize um teste automatizado que o verifique.

O projeto tem testes unitários colocados junto ao código, testes de integração técnicos em `apps/web/tests/typical/integration/`, testes de sistema para o Worker e a base de dados em `tests/system/` e cenários Playwright-BDD em `features/`, com bindings em `apps/web/tests/acceptance/e2e/`. Use `bun run test:unit` para os testes sem outro sistema, `bun run test:integration` para dependências externas sem o Worker compilado, `bun run test:system` para o Worker compilado e `bun run test:e2e` para o browser. Os três últimos comandos usam PostgreSQL descartável e um proxy Neon HTTP via Docker Compose quando os imports dos testes requerem esses recursos. As identidades controladas usam um proxy de teste isolado; não são contas Google reais. Uma suite vazia indica que não há testes a executar, não que o comportamento foi verificado. Consulte [Testes](../../TESTING.md) para os limites atuais. Se não souber qual padrão usar ou como criar um teste, peça orientação ao sénior ou ao programador intermédio.

### 6. Verifique a funcionalidade no browser

Inicie a aplicação full-stack na raiz do repositório:

```sh
bun run dev
```

Abra `http://localhost:3001`. O comando inicia a stack Alchemy local para Cloudflare Workers. Para configurar a base e as variáveis locais, siga [Executar o perfil da empresa](run-company-profile.md). Percorra o fluxo afetado e confirme os critérios da Issue. Verifique também os estados relevantes, como listas vazias, dados inválidos e carregamento, quando se aplicarem.

Não exponha a infraestrutura de teste nem use os seus endpoints em produção.

### 7. Execute as verificações e reveja as alterações

Execute a validação completa antes de abrir a Pull Request:

```sh
bun run check
```

Este comando verifica formatação, lint, tipos, testes e build. Se falhar, corrija a causa e execute-o novamente. Se uma suite indicar que não encontrou testes, não a descreva como uma verificação bem-sucedida do comportamento.

Reveja as alterações locais:

```sh
git diff --check
git status --short
git diff
```

Confirme que o diff só contém alterações da Issue, que os critérios estão cobertos e que não incluiu segredos ou ficheiros `.env`. Se não conseguir executar uma verificação, indique isso na Pull Request. Não diga que passou.

### 8. Faça commit e envie a branch

Adicione apenas os ficheiros desta funcionalidade. Não use `git add .` se houver outras alterações locais.

```sh
git add <ficheiros-alterados>
git commit -m "Describe the change"
git push -u origin HEAD
```

Se precisar de alterar a funcionalidade após o commit, faça as alterações na mesma branch, volte a executar as verificações relevantes, crie outro commit e envie-o com `git push`.

### 9. Abra a Pull Request e peça revisão

No GitHub, abra uma Pull Request da sua branch para `main`. Inclua:

- Uma descrição curta do que mudou.
- Uma ligação à Issue, por exemplo `Closes #123`.
- Os testes e verificações executados, incluindo a verificação manual no browser.
- Qualquer verificação que não conseguiu executar.

Espere que as verificações automáticas da Pull Request passem. Peça revisão ao sénior ou ao programador intermédio e espere pela aprovação antes do merge. O GitHub não exige atualmente uma aprovação para integrar alterações em `main`, só uma Pull Request. Neste fluxo, a revisão continua a ser necessária.

Se receber comentários, responda-lhes e faça as alterações na mesma branch. Execute novamente as verificações relevantes e envie as alterações. A Pull Request existente recebe os novos commits.

### 10. Integre a Pull Request e conclua a Issue

Depois da aprovação e de todas as verificações passarem, use **Squash and merge** no GitHub. Elimine a branch remota depois do merge. Não use force push.

Confirme que a Issue foi fechada pela ligação `Closes #123`. Se continuar aberta, confirme com o sénior ou o programador intermédio antes de a fechar. Se a equipa atualizar o quadro do projeto manualmente, mova a Issue para **Done**.

Atualize a cópia local de `main` e elimine a branch local já integrada:

```sh
git switch main
git pull --ff-only origin main
git branch -d feat/123-short-description
```

Substitua o último argumento pelo nome da sua branch. Se o Git não permitir apagá-la, não force a operação; peça ajuda.

## Se ficar bloqueado

Registe a pergunta na Issue ou na Pull Request para manter a decisão junto do trabalho. Contacte o sénior ou o programador intermédio se o comportamento esperado não estiver claro, se precisar de alterar uma área fora do pedido, se uma verificação falhar sem causa evidente ou se não souber como testar a alteração.
