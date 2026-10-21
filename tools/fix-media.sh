#!/usr/bin/env bash
# Gera cópias compatíveis com a LG OLED65A1 dos vídeos sinalizados pelo
# audit-media.sh. NUNCA apaga nem sobrescreve o original: a cópia vai ao
# lado, como "<nome>.tv.mp4" (ou numa pasta espelho, com --out-dir).
#
# Por padrão só SIMULA (mostra os comandos). Para converter de verdade: --apply
#
# Uso: tools/fix-media.sh [opções] <pasta-ou-arquivo>...
#   --apply               executa as conversões (sem isso: simulação)
#   --only-incompatible   ignora os INCERTO, converte só os INCOMPATIVEL
#   --out-dir DIR         grava em DIR, espelhando as subpastas, em vez de ao lado
#   --crf N               qualidade do x264 quando o vídeo precisa ser recodificado (padrão 20)
#
# O que é feito, por arquivo:
#   vídeo H.264 8 bits/HEVC/VP9/AV1 -> copiado (sem perda); outros -> H.264 8 bits
#   áudio AAC/AC3/E-AC3/MP3        -> copiado; DTS/TrueHD/Opus/FLAC/... -> AAC
#   contêiner                      -> MP4 com faststart (legendas embutidas são descartadas)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=media-lib.sh
source "$HERE/media-lib.sh"

usage() { sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 1; }
APPLY=0 ONLY_INCOMPAT=0 OUT_DIR="" CRF=20
paths=()
while [ $# -gt 0 ]; do
  case "$1" in
    --apply) APPLY=1 ;;
    --dry-run) APPLY=0 ;;
    --only-incompatible) ONLY_INCOMPAT=1 ;;
    --out-dir) OUT_DIR=${2:?--out-dir precisa de um caminho}; shift ;;
    --crf) CRF=${2:?--crf precisa de um número}; shift ;;
    -h|--help) usage ;;
    -*) echo "opção desconhecida: $1" >&2; usage ;;
    *) paths+=("$1") ;;
  esac
  shift
done
[ ${#paths[@]} -gt 0 ] || usage
command -v ffprobe >/dev/null && command -v ffmpeg >/dev/null || { echo "ffmpeg/ffprobe não encontrados" >&2; exit 2; }

[ $APPLY = 1 ] && echo "== MODO CONVERSÃO: arquivos novos serão criados (originais intactos) ==" \
  || echo "== SIMULAÇÃO (nada é gravado). Use --apply para converter. =="

converted=0 skipped=0 planned=0 failed=0

process() { # <arquivo> <base-para-caminho-relativo>
  local f=$1 base=$2 target rel dir name
  probe "$f" || true
  classify
  [ "$STATUS" = OK ] && return
  [ "$STATUS" = INCERTO ] && [ $ONLY_INCOMPAT = 1 ] && return
  if [ "$FIX_VIDEO" = none ]; then
    echo "PULADO  $f -> $REASON"; skipped=$((skipped + 1)); return
  fi
  name=$(basename "$f"); name=${name%.*}
  if [ -n "$OUT_DIR" ]; then
    rel=$(dirname "${f#"$base"/}")
    [ "$f" = "$base" ] && rel=.
    dir="$OUT_DIR/$rel"
  else
    dir=$(dirname "$f")
  fi
  target="$dir/$name.tv.mp4"
  if [ -e "$target" ]; then
    echo "JÁ EXISTE  $target (nada feito)"; skipped=$((skipped + 1)); return
  fi

  local args=(-hide_banner -loglevel error -stats -n -i "$f" -map 0:v:0 -map "0:a?" -sn -dn -map_metadata 0)
  if [ "$FIX_VIDEO" = copy ]; then
    args+=(-c:v copy)
    [ "$VCODEC" = hevc ] && args+=(-tag:v hvc1)
  else
    args+=(-c:v libx264 -preset medium -crf "$CRF" -pix_fmt yuv420p -profile:v high -level:v 4.1)
  fi
  if [ -n "$ACODECS" ]; then
    local i=0 a ch codecs chans
    IFS='+' read -ra codecs <<<"$ACODECS"
    IFS='+' read -ra chans <<<"$ACHANNELS_ALL"
    for a in "${codecs[@]}"; do
      case "$a" in
        aac|ac3|eac3|mp3) args+=("-c:a:$i" copy) ;;
        *)
          ch=${chans[$i]:-2}
          if [ "$ch" -gt 2 ]; then args+=("-c:a:$i" aac "-b:a:$i" 384k); else args+=("-c:a:$i" aac "-b:a:$i" 192k); fi ;;
      esac
      i=$((i + 1))
    done
  fi
  args+=(-movflags +faststart -f mp4 "$target.part")

  echo "$STATUS  $f"
  echo "  motivo: $REASON"
  echo "  saída:  $target"
  if [ $APPLY = 0 ]; then
    printf '  comando: ffmpeg'; printf ' %q' "${args[@]}"; printf ' && mv %q %q\n' "$target.part" "$target"
    planned=$((planned + 1))
    return
  fi
  mkdir -p "$dir"
  if ffmpeg "${args[@]}" </dev/null && mv -n -- "$target.part" "$target"; then
    converted=$((converted + 1))
    echo "  ok"
  else
    rm -f -- "$target.part"
    failed=$((failed + 1))
    echo "  FALHOU (original intacto)"
  fi
}

for p in "${paths[@]}"; do
  p=${p%/}
  if [ -d "$p" ]; then
    while IFS= read -r -d '' f; do process "$f" "$p"; done < <(find_media "$p")
  elif [ -f "$p" ]; then
    process "$p" "$(dirname "$p")"
  else
    echo "não existe: $p" >&2
  fi
done

echo
if [ $APPLY = 0 ]; then
  echo "Simulação: $planned arquivo(s) seriam convertidos, $skipped pulado(s). Rode de novo com --apply."
else
  echo "Convertidos: $converted · pulados: $skipped · falhas: $failed"
  [ $converted -gt 0 ] && cat <<'MSG'

Próximo passo: confira as cópias .tv.mp4 na TV. Atenção: o VIDYA agrupa arquivos
pelo número inicial do nome; com "01 Aula.mkv" e "01 Aula.tv.mp4" na mesma pasta,
só um vira aula. Depois de conferir, tire o original da pasta do curso (guarde-o
em outro lugar) e mande o VIDYA reescanear o curso.
MSG
fi
