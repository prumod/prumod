# Restaurar a cópia de segurança

A cópia de segurança diária guarda os dados recolhidos: concursos, anúncios, lotes, entidades adjudicantes e recolhas. Cada dia fica numa release `backup-AAAA-MM-DD` do repositório privado `prumod/cairn-backups`, com dois ficheiros: `collection.dump` e `manifest.json`. O workflow que a cria está em [apps/backup/workflow/daily-backup.yml](../../apps/backup/workflow/daily-backup.yml).

Reposição em produção é só do responsável do produto, à mão. Um agente nunca repõe produção ([Verificações dos agentes](../agents/checks.md#irreversible-changes-target)).

## Antes de começar

- Cliente PostgreSQL 18, com `pg_restore` na versão 18. O servidor de produção é o 18.6 do repositório.
- Docker, para um servidor PostgreSQL 18.6 descartável.
- Bun 1.3.14 e um clone de `prumod` com as migrações do commit da cópia. A pasta `packages/db/migrations` tem de conter o `lastMigration` do manifest.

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

Ainda não existe um procedimento verificado para repor em produção. O desenho exige que a reposição só insira linhas em falta e nunca trunque as tabelas, porque as tabelas da web referenciam as públicas com `RESTRICT` ([Cópia de segurança](../reference/technical-design-now-discovery.md#irreversible-actions)). Escreva esse runbook e ensaie-o no estágio de teste antes de o usar em produção.

## Se a verificação falhar

| Mensagem                                              | Causa                                             | O que fazer                                              |
| ----------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------- |
| `The dump's checksum does not match its manifest.`    | O ficheiro foi alterado ou descarregado mal.      | Descarregue a release de novo.                           |
| `The restored row counts differ from the manifest: …` | A cópia não repõe as linhas que o manifest diz.   | Não use a cópia. Abra uma issue com a mensagem completa. |
| `The row counts fell below the previous backup: …`    | Há menos linhas do que na cópia anterior.         | Não repor sem investigar primeiro a causa.               |
| `The migrations folder does not hold …`               | O clone não tem a migração que o manifest nomeia. | Atualize o clone para um commit que a contenha.          |
