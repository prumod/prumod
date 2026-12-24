#!/usr/bin/env bash
# shellcheck disable=SC1087

set -euo pipefail

if [[ -t 1 ]] && command -v tput >/dev/null 2>&1 && [[ "$(tput colors 2>/dev/null || echo 0)" -ge 8 ]]; then
  BOLD=$(tput bold)
  DIM=$(tput dim)
  RESET=$(tput sgr0)
  BLUE=$(tput setaf 4)
  GREEN=$(tput setaf 2)
  YELLOW=$(tput setaf 3)
  RED=$(tput setaf 1)
else
  BOLD=""
  DIM=""
  RESET=""
  BLUE=""
  GREEN=""
  YELLOW=""
  RED=""
fi

TOTAL_STAGES=0

_STAGE_INDEX=0
ENV_FILE="${ENV_FILE:-.env}"
WRITTEN_ENV=()
WRITTEN_SECRET=()
SKIPPED=()

_clear() {
  [[ -t 1 ]] || return 0
  if command -v tput >/dev/null 2>&1; then tput clear; else printf '\033[2J\033[3J\033[H'; fi
}

banner() {
  _clear
  printf '\n%s%s  %s%s\n' "$BOLD" "$BLUE" "$1" "$RESET"
  printf '%s  %s stages%s\n\n' "$DIM" "$TOTAL_STAGES" "$RESET"
  printf '%s  You drive the browser; this wizard tells you exactly what to do and\n' "$DIM"
  printf '  captures the values you copy back. Stop any time with Ctrl-C and re-run\n'
  printf '  later, since it remembers values already saved.%s\n' "$RESET"
  pause "Ready to start?"
}

stage() {
  _clear
  _STAGE_INDEX=$((_STAGE_INDEX + 1))
  printf '\n%s%s▸ Stage %s/%s · %s%s\n' \
    "$BOLD" "$BLUE" "$_STAGE_INDEX" "$TOTAL_STAGES" "$1" "$RESET"
}

say() { printf '  %s\n' "$1"; }
step() { printf '  %s•%s %s\n' "$BLUE" "$RESET" "$1"; }
note() { printf '  %s%s%s\n' "$DIM" "$1" "$RESET"; }
warn() { printf '  %s⚠ %s%s\n' "$YELLOW" "$1" "$RESET"; }

open_url() {
  local url="$1"
  printf '  %s↗ opening%s %s\n' "$GREEN" "$RESET" "$url"
  {
    if command -v wslview >/dev/null 2>&1; then
      wslview "$url"
    elif command -v explorer.exe >/dev/null 2>&1; then
      explorer.exe "$url"
    elif command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$url"
    elif command -v open >/dev/null 2>&1; then
      open "$url"
    else false; fi
  } >/dev/null 2>&1 || warn "couldn't open a browser, so visit it manually: $url"
}

pause() {
  printf '  %s%s%s ' "$DIM" "${1:-Press Enter to continue}" "$RESET"
  read -r _ || true
}

confirm() {
  local reply=""
  printf '  %s? %s [y/N] ' "$YELLOW" "$1"
  read -r reply || true
  [[ "$reply" =~ ^[Yy] ]]
}

_existing() {
  [[ -f "$ENV_FILE" ]] || return 1
  local line value sq="'\\''"
  line=$(grep -E "^${1}=" "$ENV_FILE" | tail -n1) || return 1
  value="${line#*=}"
  if [[ "$value" == \'*\' ]]; then
    value="${value:1:${#value}-2}"
    value="${value//"$sq"/\'}"
  fi
  printf '%s' "$value"
}

ask() {
  local key="$1" prompt="$2" current input s=$'\001' e=$'\002' p rc=0
  current=$(_existing "$key" || true)
  p="  $s$BOLD$e$prompt$s$RESET$e "
  [[ -n "$current" ]] && p+="$s$DIM$e[Enter keeps current]$s$RESET$e "
  read -e -r -p "$p" input || rc=1
  if ((rc)) && [[ -z "$input" ]]; then return 1; fi
  [[ -z "$input" && -n "$current" ]] && input="$current"
  printf -v "$key" '%s' "$input"
}

ask_secret() {
  local key="$1" prompt="$2" current input rc=0
  current=$(_existing "$key" || true)
  if [[ -n "$current" ]]; then
    printf '  %s%s%s %s[Enter keeps current]%s ' "$BOLD" "$prompt" "$RESET" "$DIM" "$RESET"
  else
    printf '  %s%s%s ' "$BOLD" "$prompt" "$RESET"
  fi
  read -rs input || rc=1
  printf '\n'
  if ((rc)) && [[ -z "$input" ]]; then return 1; fi
  [[ -z "$input" && -n "$current" ]] && input="$current"
  printf -v "$key" '%s' "$input"
}

write_env() {
  local key="$1" value="$2" tmp sq="'\\''"
  [[ -e "$ENV_FILE" ]] || (umask 077 && : >"$ENV_FILE")
  tmp=$(mktemp)
  grep -vE "^${key}=" "$ENV_FILE" >"$tmp" || true
  printf "%s='%s'\n" "$key" "${value//\'/$sq}" >>"$tmp"
  cat "$tmp" >"$ENV_FILE"
  rm -f "$tmp"
  WRITTEN_ENV+=("$key")
  printf '  %s✓ wrote%s %s → %s\n' "$GREEN" "$RESET" "$key" "$ENV_FILE"
}

set_secret() {
  local name="$1" value="$2"
  if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
    if printf '%s' "$value" | gh secret set "$name" >/dev/null 2>&1; then
      WRITTEN_SECRET+=("$name")
      printf '  %s✓ set%s GitHub secret %s\n' "$GREEN" "$RESET" "$name"
      return
    fi
  fi
  SKIPPED+=("GitHub secret $name (set it manually: gh secret set $name)")
  warn "skipped GitHub secret $name: gh not ready; set it later"
}

set_var() {
  local name="$1" value="$2"
  if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
    if gh variable set "$name" --body "$value" >/dev/null 2>&1; then
      printf '  %s✓ set%s GitHub variable %s\n' "$GREEN" "$RESET" "$name"
      return
    fi
  fi
  SKIPPED+=("GitHub variable $name")
  warn "skipped GitHub variable $name, gh not ready; set it later"
}

finish() {
  _clear
  printf '\n%s%s  ✓ Setup complete%s\n' "$BOLD" "$GREEN" "$RESET"
  ((${#WRITTEN_ENV[@]})) && note "wrote ${#WRITTEN_ENV[@]} value(s) to $ENV_FILE: ${WRITTEN_ENV[*]}"
  ((${#WRITTEN_SECRET[@]})) && note "set ${#WRITTEN_SECRET[@]} GitHub secret(s): ${WRITTEN_SECRET[*]}"
  if ((${#SKIPPED[@]})); then
    printf '\n'
    warn "still to do by hand:"
    for s in "${SKIPPED[@]}"; do note "  - $s"; done
  fi
  printf '\n'
}

TOTAL_STAGES=7
PROJECT_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"
export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH"

stage() {
  _clear
  _STAGE_INDEX=$((_STAGE_INDEX + 1))
  printf '\nEtapa %s de %s: %s\n' "$_STAGE_INDEX" "$TOTAL_STAGES" "$1"
}
run() {
  printf '  A executar: %s\n' "$*"
  "$@"
}
fail() {
  printf '%sErro: %s%s\n' "$RED" "$1" "$RESET" >&2
  exit 1
}
as_root() {
  if [[ "$EUID" == 0 ]]; then
    run "$@"
  else
    command -v sudo >/dev/null 2>&1 || fail "Peça ao administrador que execute: $*"
    run sudo "$@"
  fi
}
docker_daemon_up() {
  if [[ "$EUID" == 0 ]]; then docker info; else sudo docker info; fi >/dev/null 2>&1
}
trap 'printf "\nA configuração falhou. Corrija o erro acima e volte a executar este script.\n" >&2' ERR

say "Configuração do Prumod Web para Ubuntu e WSL."
say "Os comandos são automáticos. O sudo pode pedir a sua palavra-passe."
say "Pode interromper com Ctrl+C e voltar a executar o script."

stage "Verificar o sistema e instalar as ferramentas de base"
[[ "$(uname -s)" == Linux && -f /etc/os-release ]] || fail "Este script requer Ubuntu ou Ubuntu em WSL. No Windows, use scripts/setup-project.ps1."
. /etc/os-release
[[ "${ID:-}" == ubuntu ]] || fail "Este script suporta Ubuntu. Sistema detetado: ${ID:-desconhecido}."
case "$(uname -m)" in
x86_64) NODE_ARCH=x64 ;;
aarch64) NODE_ARCH=arm64 ;;
*) fail "Arquitetura não suportada: $(uname -m)." ;;
esac
missing=()
for tool in git curl unzip xz sha256sum tar setfacl; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    case "$tool" in
    xz) missing+=(xz-utils) ;;
    sha256sum) missing+=(coreutils) ;;
    setfacl) missing+=(acl) ;;
    *) missing+=("$tool") ;;
    esac
  fi
done
if ((${#missing[@]})); then
  as_root apt-get update
  as_root apt-get install -y "${missing[@]}" ca-certificates
fi
run git --version

stage "Instalar o Docker"
say "O Docker serve a base de dados local e os testes."
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  as_root apt-get update
  as_root apt-get install -y docker.io docker-compose-v2
  docker compose version >/dev/null 2>&1 || fail "O Docker Compose v2 não ficou disponível. Instale-o seguindo https://docs.docker.com/engine/install/ubuntu/ e repita a configuração."
fi
if ! docker info >/dev/null 2>&1; then
  if [[ -d /run/systemd/system ]]; then
    as_root systemctl enable --now docker
  else
    as_root service docker start
  fi
  for _ in $(seq 1 30); do
    docker_daemon_up && break
    sleep 1
  done
fi
DOCKER_GROUP_ADDED=0
if [[ "$EUID" != 0 ]] && ! docker info >/dev/null 2>&1; then
  say "A dar a $(id -un) acesso ao Docker. O grupo docker equivale a acesso de administrador neste computador."
  as_root usermod -aG docker "$(id -un)"
  as_root setfacl -m "u:$(id -un):rw" /var/run/docker.sock
  DOCKER_GROUP_ADDED=1
fi
docker info >/dev/null 2>&1 || fail "O Docker não respondeu. Em WSL sem systemd, ative o systemd ou use o Docker Desktop com integração WSL."
run docker compose version

stage "Instalar Bun 1.3.14 e verificar Node.js"
TMP_SETUP=$(mktemp -d)
trap 'rm -rf -- "$TMP_SETUP"' EXIT
download() {
  run curl --fail --silent --show-error --location \
    --connect-timeout 10 --max-time 300 --retry 3 --retry-max-time 300 "$1" --output "$2"
}
if ! command -v bun >/dev/null 2>&1 || [[ "$(bun --version)" != 1.3.14 ]]; then
  say "A descarregar o instalador oficial do Bun."
  download https://bun.sh/install "$TMP_SETUP/install-bun.sh"
  run env BUN_INSTALL="$HOME/.bun" bash "$TMP_SETUP/install-bun.sh" bun-v1.3.14
fi
[[ "$(bun --version)" == 1.3.14 ]] || fail "Não foi possível ativar o Bun 1.3.14."
node_ready() {
  command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit((a>24 || (a===24 && b>=11)) && typeof require("node:fs").globSync === "function" ? 0 : 1)'
}
if ! node_ready; then
  NODE_VERSION=24.22.0
  archive="node-v$NODE_VERSION-linux-$NODE_ARCH.tar.xz"
  base="https://nodejs.org/dist/v$NODE_VERSION"
  download "$base/$archive" "$TMP_SETUP/$archive"
  download "$base/SHASUMS256.txt" "$TMP_SETUP/SHASUMS256.txt"
  (
    cd "$TMP_SETUP"
    grep "  $archive$" SHASUMS256.txt | sha256sum --check
  )
  destination="$HOME/.local/share/cairn/node-v$NODE_VERSION-linux-$NODE_ARCH"
  mkdir -p "$HOME/.local/share/cairn" "$HOME/.local/bin"
  run tar -xJf "$TMP_SETUP/$archive" -C "$HOME/.local/share/cairn"
  if [[ -e "$HOME/.local/bin/node" || -L "$HOME/.local/bin/node" ]]; then
    fail "Já existe $HOME/.local/bin/node. Atualize-o para Node.js 24.11 ou superior e repita a configuração. O script não o substitui."
  fi
  ln -s "$destination/bin/node" "$HOME/.local/bin/node"
  hash -r
fi
node_ready || fail "É necessário Node.js 24.11 ou superior."
run node --version
run bun --version
persist_path() {
  local profile="$1"
  [[ -f "$profile" ]] || return 0
  grep -qF '# >>> cairn-web >>>' "$profile" && return 0
  # shellcheck disable=SC2016
  printf '\n# >>> cairn-web >>>\nexport PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH"\n# <<< cairn-web <<<\n' >>"$profile"
  say "PATH acrescentado a $profile."
}
persist_path "$HOME/.bashrc"
persist_path "$HOME/.zshrc"

stage "Instalar as dependências do projeto"
run bun install --frozen-lockfile

stage "Preparar Gitleaks e Chromium"
if [[ ! -x .tools/gitleaks ]] || [[ "$(.tools/gitleaks version)" != 8.30.0 ]]; then
  run bash scripts/install-gitleaks.sh
fi
run bunx --no-install playwright install --with-deps chromium

stage "Preparar o ambiente de desenvolvimento"
say "A base de dados local corre em Docker (compose.dev.yaml) e guarda os dados entre execuções."
run bun run dev:db
run curl --fail --silent --show-error --max-time 10 --request POST http://127.0.0.1:54321/sql \
  --header 'Content-Type: application/json' \
  --header 'Neon-Connection-String: postgres://postgres:local-dev-only@db.localtest.me/cairn' \
  --data '{"query":"select 1","params":[]}' --output /dev/null
ENV_LOCAL=packages/infra/.env.local
if [[ ! -f "$ENV_LOCAL" ]]; then
  (
    umask 077
    {
      printf '# Valores locais para `bun run dev`. Ignorado pelo Git: não o submeta.\n'
    } >"$ENV_LOCAL"
  )
fi
ensure_env() {
  grep -qE "^$1=" "$ENV_LOCAL" || printf '%s=%s\n' "$1" "$2" >>"$ENV_LOCAL"
}
ensure_env DATABASE_URL "postgres://postgres:local-dev-only@db.localtest.me:54321/cairn"
ensure_env BETTER_AUTH_SECRET "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
say "Ficheiro $ENV_LOCAL pronto."

stage "Verificar o projeto"
run bun run check
say "Configuração concluída. As verificações terminaram sem erros."
say "As suites sem testes indicam uma omissão, não comprovam o comportamento da aplicação."
say "A base de dados local está a correr e migrada. Depois de atualizar o repositório, execute bun run dev:db."
say "Abra um novo terminal (ou execute source ~/.bashrc) para carregar o PATH."
if ((DOCKER_GROUP_ADDED)); then
  say "Termine a sessão e volte a entrar para o grupo docker ficar ativo em todos os terminais."
fi
say "Depois execute bun run dev e abra http://localhost:3001."
say "Discord, WhatsApp e publicação são configurações separadas."
