# Restaurar a cópia de segurança

A cópia de segurança diária guarda os dados recolhidos: concursos, anúncios, lotes, entidades adjudicantes e recolhas. Cada dia fica numa release `backup-AAAA-MM-DD` do repositório privado `prumod/cairn-backups`, com dois ficheiros: `collection.dump` e `manifest.json`. O workflow que a cria está em [apps/backup/workflow/daily-backup.yml](../../apps/backup/workflow/daily-backup.yml).

Reposição em produção é só do responsável do produto, à mão. Um agente nunca repõe produção ([Verificações dos agentes](../agents/checks.md#irreversible-changes)).

**Modelo de confiança.** O workflow executa só o commit que o `/healthz` de produção indica, e só se esse commit for um commit do branch `main` de `prumod/prumod`. Esse código tem a senha do `cairn_backup`, mas só o job de publicação tem o token de escrita, e esse job não executa código de `prumod`.

## Antes de começar

- Cliente PostgreSQL 18, com `pg_restore` na versão 18. O servidor de produção é um Neon cuja versão o repositório não fixa; `pg_restore` tem de ser, pelo menos, da versão maior desse servidor. O repositório verifica a versão 18 com o servidor 18.6 de `compose.test.yaml`.
- Docker, para um servidor PostgreSQL 18.6 descartável.
- Bun 1.3.14 e um clone de `prumod` com as migrações do commit da cópia. A pasta `packages/db/migrations` tem de conter o `lastMigration` do manifest.

## 0. Dar ao `cairn_backup` uma senha de entrada (uma vez)

A migração cria `cairn_backup` sem senha. Este passo, feito pelo dono da base no endpoint direto do Neon, dá-lhe uma.

1. Gere a senha e guarde-a só no ambiente do terminal:

   ```sh
   export BACKUP_PW="$(openssl rand -hex 24)"
   ```

2. Ligue-se como dono da base. Defina no ambiente `PGHOST` (endpoint direto), `PGPORT=5432`, `PGSSLMODE=require`, `PGUSER`, `PGDATABASE` e `PGPASSWORD`, sem URL na linha de comandos. Depois execute:

   ```sh
   psql -X -v ON_ERROR_STOP=1 <<SQL
   ALTER ROLE cairn_backup LOGIN PASSWORD '$BACKUP_PW';
   SQL
   ```

3. Em `prumod/cairn-backups`, crie o segredo `BACKUP_DATABASE_URL` com a URL do utilizador `cairn_backup` no endpoint direto, com `?sslmode=require`. Nenhum ficheiro guarda a senha.
4. Apague as variáveis: `unset BACKUP_PW PGHOST PGPORT PGSSLMODE PGUSER PGDATABASE PGPASSWORD`.

## 1. Obter a cópia

1. Abra `https://github.com/prumod/cairn-backups/releases` e escolha a release `backup-AAAA-MM-DD`.
2. Descarregue `collection.dump` e `manifest.json` para uma pasta nova, por exemplo `~/copias/AAAA-MM-DD`.

## 2. Verificar a soma

Na pasta da cópia, execute:

```sh
sha256sum collection.dump
grep '"checksum"' manifest.json
```

Os dois valores têm de ser iguais. Se não forem, descarregue a cópia de novo. Não a use.

## 3. Repor numa base descartável e verificar

Inicie um servidor PostgreSQL 18.6 descartável. Use a mesma imagem que o `compose.test.yaml` fixa:

```sh
export PGPW="$(openssl rand -hex 16)"
docker run -d --name cairn-restore -e POSTGRES_PASSWORD="$PGPW" -p 127.0.0.1:54399:5432 postgres:18.6@sha256:74935e72241653ca55e0414067e6d8763aceb8a810eb51b452253ec3dcfc4336
```

Espere cerca de cinco segundos. Depois, na raiz do clone de `prumod`, execute:

```sh
RESTORE_ADMIN_URL="postgresql://postgres:$PGPW@127.0.0.1:54399/postgres" bun apps/backup/src/restoreCheck.ts --dump ~/copias/AAAA-MM-DD
```

O resultado esperado é uma linha `Restore check passed: AAAA-MM-DD, migrated to <lastMigration>.` e saída 0.

O comando cria uma base `restore_check_…`, repõe os dados nela, compara as contagens com o manifest e apaga a base. Para acrescentar a comparação com a cópia anterior, junte `--previous <pasta-da-cópia-anterior>/manifest.json`. Uma contagem mais baixa do que a anterior falha a verificação.

Quando terminar, pare o servidor:

```sh
docker rm -f cairn-restore
```

## 4. Reposição em produção

Só o responsável do produto a faz, à mão. Ensaie este procedimento no estágio `testing` antes da primeira reposição real.

A reposição só acrescenta as linhas que faltam em produção. Não apaga, não atualiza e não trunca nenhuma tabela, porque as tabelas da web referenciam as públicas com `RESTRICT` ([Cópia de segurança](../reference/technical-design-now-discovery.md#irreversible-actions)). Os dois ficheiros SQL estão em `apps/backup/sql/` do clone.

Faça os passos seguintes com o clone de `prumod` no commit da cópia e o servidor descartável da secção 3 ligado. Use o mesmo terminal em toda a secção 4: cada `export` fica definido nos passos seguintes. `<clone>` é o caminho absoluto da pasta desse clone, por exemplo `/home/operador/prumod`.

**4.1 Repor a cópia numa base de trabalho.** Esta base fica no servidor descartável e não toca em produção:

```sh
cd <clone>
export PGHOST=127.0.0.1 PGPORT=54399 PGUSER=postgres PGPASSWORD="$PGPW"
createdb cairn_restore
DATABASE_URL="postgresql://postgres:$PGPW@127.0.0.1:54399/cairn_restore" bun run db:migrate
pg_restore --data-only --no-owner --exit-on-error --dbname cairn_restore ~/copias/AAAA-MM-DD/collection.dump
```

**4.2 Exportar as sete tabelas para CSV.** Os ficheiros ficam numa pasta nova:

```sh
mkdir ~/copias/AAAA-MM-DD/csv && cd ~/copias/AAAA-MM-DD/csv
psql -X -v ON_ERROR_STOP=1 --dbname cairn_restore -f <clone>/apps/backup/sql/export-collection.sql
```

**4.3 Inserir as linhas em falta em produção.** Defina no mesmo terminal as variáveis de produção. Elas substituem as do servidor descartável, incluindo `PGPORT=54399`. `PGSSLMODE=require` define-se só aqui, porque o servidor descartável não usa SSL. Defina `PGPASSWORD` sem a escrever na linha de comandos. O script abre e fecha a sua própria transação: se parar, nada fica gravado.

```sh
export PGHOST=<endpoint direto> PGPORT=5432 PGSSLMODE=require PGUSER=<dono da base> PGDATABASE=<base de produção>
read -r -s PGPASSWORD && export PGPASSWORD
cd ~/copias/AAAA-MM-DD/csv
psql -X -v ON_ERROR_STOP=1 -f <clone>/apps/backup/sql/insert-missing-rows.sql
```

- Resultado esperado: uma linha `INSERT 0 n` por tabela, depois `COMMIT`, e saída 0.
- Se a saída tiver `Nothing was inserted`, nada foi gravado. Não repita sem investigar a causa. Abra uma issue com a mensagem completa.

**4.4 Verificar.** Depois da reposição, as contagens de produção têm de ser iguais ou maiores do que as do `manifest.json`.

**4.5 Limpar.** Apague o servidor descartável e as variáveis:

```sh
docker rm -f cairn-restore
unset PGHOST PGPORT PGSSLMODE PGUSER PGDATABASE PGPASSWORD PGPW
```

## Retenção e alertas

- **Retenção.** Nada é apagado: todas as releases `backup-AAAA-MM-DD` ficam. A poda do desenho (as últimas 30 e a primeira de cada mês, só depois de um envio bem-sucedido) ainda não existe ([#345](https://github.com/prumod/prumod/issues/345)), e [apps/backup/workflow/daily-backup.yml](../../apps/backup/workflow/daily-backup.yml) diz o mesmo.
- **Alerta por falha.** Um dia que falha (dump, verificação, publicação ou a base acima de 400 MB) deixa a execução do workflow em erro, e o GitHub envia o seu e-mail de execução falhada. O workflow também envia `/fail` ao monitor `daily-backup` do Healthchecks.io, que avisa de imediato.
- **Alerta por falta.** Só o Healthchecks.io avisa de um dia em que o workflow nem chegou a correr (por exemplo, um workflow agendado que o GitHub desativou): cada envio verificado faz um ping, e o monitor `daily-backup` (período de 24 h, tolerância de 2 h) avisa 26 h depois do último. Sem o segredo `HEALTHCHECKS_PING_URL` no repositório privado, a execução falha depois do envio e nenhum ping chega ao Healthchecks.io.
- **Estado.** Ainda não há cópias diárias: o repositório `prumod/cairn-backups` não existe, e o monitor não está ativo. Os passos para o ativar estão no [guia de monitorização](monitor-scheduled-jobs.md), em inglês.
- **Tamanho.** A execução falha quando a base de dados ocupa mais de 400 MB, para avisar antes de o Neon Free (0,5 GB) deixar de aceitar escritas. Nesse dia não há cópia: o limite é verificado antes do dump.

## Se a verificação falhar

| Mensagem                                                          | Causa                                                    | O que fazer                                                                        |
| ----------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `The dump's checksum does not match its manifest.`                | O ficheiro foi alterado ou descarregado mal.             | Descarregue a release de novo.                                                     |
| `The dump holds tables that are not collection tables: …`         | A cópia tem dados de tabelas que não são da recolha.     | Não use a cópia. Abra uma issue com a mensagem completa.                           |
| `The dump lacks collection tables: …`                             | A cópia não tem os dados de todas as tabelas da recolha. | Não use a cópia. Abra uma issue com a mensagem completa.                           |
| `The restored row counts differ from the manifest: …`             | A cópia não repõe as linhas que o manifest diz.          | Não use a cópia. Abra uma issue com a mensagem completa.                           |
| `The row counts fell below the previous backup: …`                | Há menos linhas do que na cópia anterior.                | Não repor sem investigar primeiro a causa.                                         |
| `The migrations folder does not hold …`                           | O clone não tem a migração que o manifest nomeia.        | Atualize o clone para um commit que a contenha.                                    |
| `The database uses … MB, above the 400.0 MB limit of the backup.` | A base de dados ocupa mais de 400 MB.                    | Veja o que ocupa o espaço, ou mude de plano, antes de o Neon Free chegar a 0,5 GB. |
