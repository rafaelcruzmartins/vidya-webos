#!/bin/sh
# Renova a sessão do Developer Mode da TV LG chamando o endpoint usado pela
# comunidade webOS (webosbrew/dev-utils, scripts/devmode-reset.sh):
#   https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=<token>
# Resposta observada: {"result":"success"|"fail","errorCode":"...","errorMsg":"..."}
#
# Variáveis:
#   DEVMODE_TOKEN       token da sessão (conteúdo de /var/luna/preferences/devmode_enabled na TV)
#   DEVMODE_TOKEN_FILE  alternativa: arquivo com o token (ex.: Docker secret)
#   TV_HOST             opcional: IP da TV; se houver chave SSH em /ssh/tv_webos, o token é
#                       relido da TV a cada ciclo (útil se o Dev Mode for reativado)
#   INTERVAL_HOURS      intervalo entre renovações (padrão 24)
#   RETRY_MINUTES       espera após falha (padrão 60)
#   RUN_ONCE=1          renova uma vez e sai (para cron externo)
set -u
URL_RESET="https://developer.lge.com/secure/ResetDevModeSession.dev"
URL_CHECK="https://developer.lge.com/secure/CheckDevModeSession.dev"
INTERVAL_HOURS=${INTERVAL_HOURS:-24}
RETRY_MINUTES=${RETRY_MINUTES:-60}
SSH_KEY=${SSH_KEY:-/ssh/tv_webos}
CACHE=/tmp/devmode_token

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

get_token() {
  if [ -n "${TV_HOST:-}" ] && [ -r "$SSH_KEY" ]; then
    t=$(ssh -i "$SSH_KEY" -o ConnectTimeout=5 -o StrictHostKeyChecking=accept-new \
      -o UserKnownHostsFile=/tmp/known_hosts -p 9922 "prisoner@$TV_HOST" \
      cat /var/luna/preferences/devmode_enabled 2>/dev/null | tr -d '\r\n ')
    if [ -n "$t" ]; then
      echo "$t" >"$CACHE"
      echo "$t"
      return
    fi
    log "aviso: não li o token da TV $TV_HOST (desligada?); usando o configurado" >&2
  fi
  if [ -n "${DEVMODE_TOKEN_FILE:-}" ] && [ -r "$DEVMODE_TOKEN_FILE" ]; then
    tr -d '\r\n ' <"$DEVMODE_TOKEN_FILE"
  elif [ -n "${DEVMODE_TOKEN:-}" ]; then
    echo "$DEVMODE_TOKEN" | tr -d '\r\n '
  elif [ -r "$CACHE" ]; then
    cat "$CACHE"
  fi
}

# mascara o token no log: só os 4 primeiros caracteres
mask() { printf '%.4s…' "$1"; }

renew() {
  token=$(get_token)
  if [ -z "$token" ]; then
    log "ERRO: sem token. Defina DEVMODE_TOKEN (ou DEVMODE_TOKEN_FILE, ou TV_HOST + chave SSH)."
    return 1
  fi
  body=$(curl -sS --max-time 20 --retry 2 "$URL_RESET?sessionToken=$token" 2>&1)
  rc=$?
  case "$body" in
    *'"result":"success"'*)
      log "ok: sessão renovada (token $(mask "$token")): $body"
      check=$(curl -sS --max-time 20 "$URL_CHECK?sessionToken=$token" 2>&1)
      log "estado da sessão: $check"
      return 0 ;;
  esac
  log "FALHA (curl=$rc, token $(mask "$token")): $body"
  return 1
}

while :; do
  if renew; then
    [ "${RUN_ONCE:-0}" = 1 ] && exit 0
    sleep $((INTERVAL_HOURS * 3600))
  else
    [ "${RUN_ONCE:-0}" = 1 ] && exit 1
    sleep $((RETRY_MINUTES * 60))
  fi
done
