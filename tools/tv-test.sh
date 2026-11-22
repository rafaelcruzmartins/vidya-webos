#!/usr/bin/env bash
# Atalhos para testar o app na TV real e no servidor real, a partir de um PC
# na mesma rede. Rode da raiz do repositório.
#
#   tools/tv-test.sh check                  # dependências, TV e servidor alcançáveis
#   tools/tv-test.sh setup <IP-da-TV>       # cadastra a TV como "tv" no ares (porta 9922, prisoner)
#   tools/tv-test.sh key                    # baixa a chave SSH (pede a passphrase mostrada na TV)
#   tools/tv-test.sh install                # gera o .ipk se faltar, instala e abre o app
#   tools/tv-test.sh api                    # confere o contrato do servidor (só leitura)
#   tools/tv-test.sh smoke                  # controla o app na TV pelo DevTools e testa o fluxo
#   tools/tv-test.sh probe [opções]         # testa o decodificador da TV em cada aula
#   tools/tv-test.sh drive <args>           # repassa para tools/tv-drive.mjs (state, keys, screenshot)
#   tools/tv-test.sh mock                   # sobe o servidor mock (H.264) na porta 31415 da rede
#   tools/tv-test.sh token                  # grava o token do Dev Mode em tools/devmode-renew/.env
#
# Variáveis: TV_DEVICE (padrão "tv"), TV_IP, VIDYA_URL, VIDYA_USER, VIDYA_PASS, TV_OUT (padrão ./tv-results)
set -euo pipefail
cd "$(dirname "$0")/.."
DEV=${TV_DEVICE:-tv}
OUT=${TV_OUT:-tv-results}
APP_ID=com.rafael.vidya

ares() { # usa o CLI global se houver; senão o do projeto (npm ci)
  local c=$1; shift
  if command -v "$c" >/dev/null; then "$c" "$@"; else npx --no-install "$c" "$@"; fi
}
ipk() { ls dist/${APP_ID}_*_all.ipk 2>/dev/null | head -1; }
tv_ip() {
  [ -n "${TV_IP:-}" ] && { echo "$TV_IP"; return; }
  ares ares-setup-device -F 2>/dev/null | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      try { const d = JSON.parse(s).find((x) => x.name === process.argv[1]); if (d) console.log(d.deviceinfo.ip); } catch (e) {}
    });' "$DEV"
}
port_open() { timeout 3 bash -c "exec 3<>/dev/tcp/$1/$2" 2>/dev/null; }

case "${1:-}" in
  check)
    ok=1
    node -e 'process.exit(+process.versions.node.split(".")[0] >= 18 ? 0 : 1)' && echo "OK    node $(node -v)" || { echo "FALHA node 18+ necessário"; ok=0; }
    [ -d node_modules ] && echo "OK    node_modules" || { echo "FALHA rode: npm ci"; ok=0; }
    ares ares-setup-device --version >/dev/null 2>&1 && echo "OK    @webos-tools/cli" || { echo "FALHA ares: npm ci (ou npm i -g @webos-tools/cli)"; ok=0; }
    command -v ffprobe >/dev/null && echo "OK    ffprobe" || echo "AVISO ffprobe ausente (só o audit-media precisa)"
    [ -n "$(ipk)" ] && echo "OK    $(ipk)" || echo "AVISO sem .ipk em dist/ (tools/tv-test.sh install gera)"
    ip=$(tv_ip || true)
    if [ -n "$ip" ]; then
      port_open "$ip" 9922 && echo "OK    TV $ip:9922 aberta (Dev Mode ligado)" || { echo "FALHA TV $ip:9922 fechada: Dev Mode desligado, TV em standby ou IP errado"; ok=0; }
    else
      echo "AVISO TV não cadastrada: tools/tv-test.sh setup <IP-da-TV>"
    fi
    if [ -n "${VIDYA_URL:-}" ]; then
      r=$(curl -s -m 5 "$VIDYA_URL/isFirstStartUp" || true)
      [ "$r" = false ] && echo "OK    VIDYA em $VIDYA_URL" || { echo "FALHA VIDYA em $VIDYA_URL respondeu: '${r}'"; ok=0; }
    else
      echo "AVISO defina VIDYA_URL=http://IP:31415 para checar o servidor"
    fi
    [ $ok = 1 ] ;;
  setup)
    ip=${2:?uso: tools/tv-test.sh setup <IP-da-TV>}
    if [ -n "$(tv_ip)" ]; then
      ares ares-setup-device -m "$DEV" -i "host=$ip" -i "port=9922" -i "username=prisoner"
    else
      ares ares-setup-device -a "$DEV" -i "host=$ip" -i "port=9922" -i "username=prisoner"
    fi
    ares ares-setup-device -l ;;
  key)
    echo "Digite a passphrase que aparece no app Developer Mode da TV (Key Server ligado)."
    ares ares-novacom --device "$DEV" --getkey
    ares ares-device --device "$DEV" --system-info ;;
  install)
    [ -n "$(ipk)" ] || npm run package
    ares ares-install --device "$DEV" "$(ipk)"
    ares ares-launch --device "$DEV" "$APP_ID" ;;
  api)
    node tools/api-check.mjs ;;
  smoke)
    node tools/tv-drive.mjs --device "$DEV" --out "$OUT" smoke ;;
  probe)
    shift; node tools/tv-drive.mjs --device "$DEV" --out "$OUT" probe "$@" ;;
  drive)
    shift; node tools/tv-drive.mjs --device "$DEV" --out "$OUT" "$@" ;;
  mock)
    echo "Na TV, use um destes endereços com a porta 31415 (login rafael / senha123):"
    hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^(192\.168|10\.|172\.)' | sed 's/^/  /' || true
    MOCK_CODEC=h264 exec node mock-server/server.js ;;
  token)
    t=$(ares ares-novacom --device "$DEV" --run "cat /var/luna/preferences/devmode_enabled" | tr -d '\r\n ')
    [ -n "$t" ] || { echo "não consegui ler o token" >&2; exit 1; }
    f=tools/devmode-renew/.env
    [ -f "$f" ] || cp tools/devmode-renew/.env.example "$f"
    if grep -q '^DEVMODE_TOKEN=' "$f"; then sed -i.bak "s|^DEVMODE_TOKEN=.*|DEVMODE_TOKEN=$t|" "$f" && rm -f "$f.bak"; else echo "DEVMODE_TOKEN=$t" >>"$f"; fi
    echo "token ${t:0:4}… gravado em $f (fora do git)" ;;
  *)
    sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
