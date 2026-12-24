# Restaurar a cópia de segurança

A cópia de segurança diária guarda a base de dados de produção inteira, incluindo contas, sessões e conversas. Fica cifrada num bucket privado do Cloudflare R2, fora do Neon. O workflow que a cria é [daily-backup.yml](../../.github/workflows/daily-backup.yml), às 03:40 UTC, no GitHub Actions. Nada depende do PC de alguém.

| Pasta no bucket       | O que guarda            | Quantas ficam |
| --------------------- | ----------------------- | ------------- |
| `daily/<AAAA-MM-DD>/` | A cópia do dia          | 30            |
| `monthly/<AAAA-MM>/`  | A primeira cópia do mês | 12            |

**Custo: 0 €.** O R2 é gratuito até 10 GB guardados por mês. Antes de enviar uma cópia, o workflow soma o que está no bucket e falha se puder passar dos 9 GB.

Cada pasta tem `database.dump.age` (a cópia cifrada) e `manifest.json` (o dia, as contagens de linhas e a soma). O `manifest.json` é enviado no fim: uma pasta sem ele não é uma cópia completa.

A reposição em produção é só do responsável do produto, à mão. Um agente nunca repõe produção ([Verificações dos agentes](../agents/checks.md#irreversible-changes)).

**A chave privada é a única forma de abrir as cópias.** Está só no gestor de senhas do responsável do produto. O GitHub e o R2 não a têm. Sem ela, as cópias não servem para nada.

## 0. Preparar (uma vez)

1. No GitHub, no ambiente `production`, configure o segredo `CAIRN_BACKUP_PASSWORD` antes do deploy. Use a mesma senha do papel `cairn_backup` na URL `BACKUP_DATABASE_URL` do ambiente `backup-production`.
2. Em **Actions**, execute «Deploy production» no branch `main`. O deploy só avança se o plano do Alchemy contiver uma única entrada para `[database]` com a ação `update` ou `noop`. O Alchemy atribui essa senha ao papel de leitura `cairn_backup` através de `packages/db/scripts/giveRoleLogins.ts`. Também reconcilia a configuração do bucket privado existente `prumod-backups` no Cloudflare R2 (jurisdição «European Union (EU)», classe «Standard»). O bucket é conservado quando a stack é destruída. O R2 remove uploads multipart incompletos após sete dias. A retenção das 30 cópias diárias e 12 mensais cabe a `apps/backup/store.sh`.
3. Mantenha a chave privada `age` (`AGE-SECRET-KEY-…`) apenas no gestor de senhas do responsável do produto. Use a chave pública correspondente (`age1…`) no GitHub. Se ainda não houver um par de chaves, instale o `age` e gere um com `age-keygen`. Em versões recentes, use `age-keygen -pq=false` porque o workflow instala o 1.1.1, que recusa as chaves `age1pq1…`.
4. No GitHub, confirme que o ambiente `backup-production` está limitado ao branch `main` e tem os valores seguintes. Reutilize as credenciais R2 existentes com «Object Read & Write» só para `prumod-backups`.

   | Tipo     | Nome                                       | Valor                                                                                       |
   | -------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- |
   | Segredo  | `BACKUP_DATABASE_URL`                      | A URL do `cairn_backup` no endpoint direto, com `?sslmode=require`                          |
   | Segredo  | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | As credenciais R2 existentes                                                                |
   | Segredo  | `HEALTHCHECKS_PING_URL`                    | Opcional: o endereço da verificação no Healthchecks.io (período de 24 h, tolerância de 2 h) |
   | Variável | `R2_BUCKET`, `R2_ENDPOINT`                 | `prumod-backups` e `https://<conta>.eu.r2.cloudflarestorage.com`                            |
   | Variável | `BACKUP_AGE_RECIPIENT`                     | A chave pública `age1…`                                                                     |

5. Execute o workflow «Daily backup» à mão, em **Actions**, e faça as secções 1 e 2 uma vez. Só isto prova que a chave privada abre as cópias.

O Alchemy lê `CAIRN_BACKUP_PASSWORD` durante o deploy. A configuração dos ambientes do GitHub, das credenciais R2 e do monitor Healthchecks.io é manual.

## 1. Abrir uma cópia

Precisa do `age`, do cliente PostgreSQL 18, do Docker, do Bun 1.3.14 e de um clone de `prumod`.

1. No painel do Cloudflare, abra o bucket e a pasta do dia. Descarregue `database.dump.age` e `manifest.json` para uma pasta nova, por exemplo `~/copias/AAAA-MM-DD`.
2. Nessa pasta, decifre a cópia. O comando pede a chave privada e não a grava:

   ```sh
   read -r -s KEY && age --decrypt --identity <(printf '%s\n' "$KEY") --output database.dump database.dump.age; unset KEY
   ```

O ficheiro `database.dump` tem dados pessoais. Apague-o quando terminar.

## 2. Repor numa base descartável e verificar

```sh
export PGPW="$(openssl rand -hex 16)"
docker run -d --name cairn-restore -e POSTGRES_PASSWORD="$PGPW" -p 127.0.0.1:54399:5432 postgres:18.6@sha256:74935e72241653ca55e0414067e6d8763aceb8a810eb51b452253ec3dcfc4336
```

Espere cerca de cinco segundos. Depois, na raiz do clone de `prumod`, execute:

```sh
RESTORE_ADMIN_URL="postgresql://postgres:$PGPW@127.0.0.1:54399/postgres" bun apps/backup/src/restoreCheck.ts --dump ~/copias/AAAA-MM-DD
```

O resultado esperado é `Restore check passed: AAAA-MM-DD.` e saída 0. O comando cria uma base vazia, repõe nela a cópia, compara as contagens de todas as tabelas com o manifest e apaga a base.

## 3. Repor tudo numa base nova

Use este caminho quando a base de produção se perdeu ou está toda estragada.

1. No Neon, crie uma base de dados **nova e vazia**. Não reponha por cima da atual.
2. Defina `PGHOST` (endpoint direto), `PGPORT=5432`, `PGSSLMODE=require`, `PGUSER` e `PGPASSWORD`, sem escrever a senha na linha de comandos, e execute:

   ```sh
   pg_restore --no-owner --no-privileges --exit-on-error --dbname <base nova> ~/copias/AAAA-MM-DD/database.dump
   ```

3. A cópia não traz as permissões dos papéis (`cairn_web` e os outros). Antes de a aplicação usar a base nova, execute as instruções `GRANT` das migrações de `packages/db/migrations`.
4. Compare as contagens com o `manifest.json` antes de apontar a aplicação para a base nova.

Este caminho ainda não foi ensaiado com a aplicação ligada. Ensaie-o no estágio `testing` antes de precisar dele.

## 4. Acrescentar só as linhas da recolha que faltam

Use este caminho quando a produção funciona, mas perdeu concursos, anúncios ou lotes. Só acrescenta: não apaga, não atualiza e não trunca nada. Os ficheiros SQL estão em `apps/backup/sql/`. Use o mesmo terminal nos passos todos; `<clone>` é o caminho absoluto do clone.

**4.1 Repor a cópia numa base de trabalho**, no servidor descartável da secção 2:

```sh
export PGHOST=127.0.0.1 PGPORT=54399 PGUSER=postgres PGPASSWORD="$PGPW"
createdb --template template0 cairn_restore
pg_restore --no-owner --no-privileges --exit-on-error --dbname cairn_restore ~/copias/AAAA-MM-DD/database.dump
```

**4.2 Exportar as sete tabelas da recolha para CSV:**

```sh
mkdir ~/copias/AAAA-MM-DD/csv && cd ~/copias/AAAA-MM-DD/csv
psql -X -v ON_ERROR_STOP=1 --dbname cairn_restore -f <clone>/apps/backup/sql/export-collection.sql
```

**4.3 Inserir as linhas em falta em produção.** O script abre e fecha a sua própria transação: se parar, nada fica gravado.

```sh
export PGHOST=<endpoint direto> PGPORT=5432 PGSSLMODE=require PGUSER=<dono da base> PGDATABASE=<base de produção>
read -r -s PGPASSWORD && export PGPASSWORD
psql -X -v ON_ERROR_STOP=1 -f <clone>/apps/backup/sql/insert-missing-rows.sql
```

- Resultado esperado: uma linha `INSERT 0 n` por tabela, depois `COMMIT`, e saída 0.
- Se a saída tiver `Nothing was inserted`, nada foi gravado. Não repita sem investigar a causa.

## Limpar

```sh
docker rm -f cairn-restore
unset PGHOST PGPORT PGSSLMODE PGUSER PGDATABASE PGPASSWORD PGPW
rm -r ~/copias/AAAA-MM-DD
```

## Alertas

- **Falha.** Um dia que falha deixa a execução em erro, e o GitHub envia o seu e-mail. Com `HEALTHCHECKS_PING_URL`, o workflow também envia `/fail` ao Healthchecks.io.
- **Falta.** Só o Healthchecks.io avisa de um dia em que o workflow nem chegou a correr, 26 h depois do último ping. Sem o segredo, nada avisa desse caso.
- **Poda.** As cópias antigas só são apagadas depois de a nova estar guardada e lida de volta. Se as cópias pararem, nada é apagado.
- **Repetição.** Uma segunda execução no mesmo dia não substitui a cópia completa desse dia. Se a primeira falhou a meio, a segunda refaz a cópia.

## Se a execução falhar

| Mensagem                                                          | Causa                                                                     | O que fazer                                                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `permission denied for table …`                                   | Uma migração criou uma tabela sem `GRANT SELECT … TO cairn_backup`.       | Acrescente a permissão numa migração nova.                                                            |
| `The dump's checksum does not match its manifest.`                | O ficheiro foi alterado ou descarregado mal.                              | Descarregue a cópia de novo.                                                                          |
| `pg_restore exited with …. Its message is withheld: …`            | A reposição falhou. Os registos são públicos e a mensagem pode ter dados. | Faça as secções 1 e 2 à mão com uma cópia recente, com `pg_restore` direto, para ver a mensagem.      |
| `The restored row counts differ from the manifest: …`             | A cópia não repõe as linhas que o manifest diz.                           | Não use a cópia. Abra uma issue com a mensagem completa.                                              |
| `The row counts fell below the previous backup: …`                | Há menos linhas da recolha do que na cópia anterior.                      | Investigue primeiro a causa.                                                                          |
| `The database uses … MB, above the 400.0 MB limit of the backup.` | A base de dados ocupa mais de 400 MB. Nesse dia não há cópia.             | Veja o que ocupa o espaço, ou mude de plano, antes de o Neon Free chegar a 0,5 GB.                    |
| `… over the free limit of 9000000000. Nothing was uploaded.`      | As cópias podiam passar o espaço gratuito do R2. Nesse dia não há cópia.  | Guarde menos cópias: baixe `keep_daily` em `apps/backup/store.sh` e apague as mais antigas no bucket. |
