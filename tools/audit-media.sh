#!/usr/bin/env bash
# Audita os vídeos de uma pasta de cursos com ffprobe e aponta o que a
# LG OLED65A1 (webOS 6) não toca: áudio DTS, AVI, codecs antigos, H.264 10 bits.
# Só lê arquivos; não altera nada.
#
# Uso: tools/audit-media.sh <pasta-dos-cursos> [pasta-do-relatório]
#   Gera <relatório>/media-audit.csv e <relatório>/media-audit-resumo.txt
#   (padrão: ./media-audit-AAAAMMDD-HHMMSS). MEDIA_EXTS="mp4 mkv avi mov" muda as extensões.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=media-lib.sh
source "$HERE/media-lib.sh"

if [ $# -lt 1 ] || [ "$1" = -h ] || [ "$1" = --help ]; then
  sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
fi
command -v ffprobe >/dev/null || { echo "ffprobe não encontrado (instale o ffmpeg)" >&2; exit 2; }
SRC=$1
[ -d "$SRC" ] || { echo "pasta não existe: $SRC" >&2; exit 2; }
OUT=${2:-./media-audit-$(date +%Y%m%d-%H%M%S)}
mkdir -p "$OUT"
CSV="$OUT/media-audit.csv"
SUM="$OUT/media-audit-resumo.txt"

echo "status,arquivo,extensao,conteiner,video,perfil,pix_fmt,audio,canais,motivo" >"$CSV"
declare -A n_status=() n_video=() n_audio=() n_ext=()
total=0
flagged=()
while IFS= read -r -d '' f; do
  total=$((total + 1))
  probe "$f" || true
  classify
  ext=${f##*.}; ext=${ext,,}
  rel=${f#"$SRC"/}
  {
    printf '%s,' "$STATUS"; csv_quote "$rel"; printf ',%s,' "$ext"; csv_quote "$CONTAINER"
    printf ',%s,' "$VCODEC"; csv_quote "$VPROFILE"; printf ',%s,%s,%s,' "$VPIXFMT" "$ACODECS" "$ACHANNELS"
    csv_quote "$REASON"; printf '\n'
  } >>"$CSV"
  n_status[$STATUS]=$(( ${n_status[$STATUS]:-0} + 1 ))
  n_video[${VCODEC:-nenhum}]=$(( ${n_video[${VCODEC:-nenhum}]:-0} + 1 ))
  n_audio[${ACODECS:-nenhum}]=$(( ${n_audio[${ACODECS:-nenhum}]:-0} + 1 ))
  n_ext[$ext]=$(( ${n_ext[$ext]:-0} + 1 ))
  if [ "$STATUS" != OK ]; then
    flagged+=("$(printf '%-13s %s\n                -> %s' "$STATUS" "$rel" "$REASON")")
    printf '%-13s %s\n  -> %s\n' "$STATUS" "$rel" "$REASON" >&2
  fi
  [ $((total % 50)) -eq 0 ] && echo "... $total arquivos" >&2
done < <(find_media "$SRC")

{
  echo "Auditoria de mídia para LG OLED65A1 (webOS 6)"
  echo "Pasta: $SRC"
  echo "Data:  $(date '+%Y-%m-%d %H:%M')"
  echo "Arquivos analisados: $total"
  echo
  echo "Por status:"
  for s in OK INCERTO INCOMPATIVEL; do printf '  %-13s %d\n' "$s" "${n_status[$s]:-0}"; done
  echo
  echo "Por extensão:";      for k in "${!n_ext[@]}"; do printf '  %-20s %d\n' "$k" "${n_ext[$k]}"; done | sort
  echo; echo "Por codec de vídeo:"; for k in "${!n_video[@]}"; do printf '  %-20s %d\n' "$k" "${n_video[$k]}"; done | sort
  echo; echo "Por áudio (faixas):"; for k in "${!n_audio[@]}"; do printf '  %-20s %d\n' "$k" "${n_audio[$k]}"; done | sort
  echo
  echo "INCOMPATIVEL = não toca no A1 (ex.: áudio DTS, H.264 10 bits)."
  echo "INCERTO      = pode ou não tocar (AVI, MPEG-4 Part 2/DivX, Opus, FLAC...). Teste na TV."
  echo
  if [ "${n_status[INCOMPATIVEL]:-0}" -gt 0 ] || [ "${n_status[INCERTO]:-0}" -gt 0 ]; then
    echo "Arquivos sinalizados:"
    printf '  %s\n' "${flagged[@]}"
    echo
    echo "Para gerar cópias compatíveis (sem apagar nada): tools/fix-media.sh \"$SRC\"  (simulação)"
  fi
} >"$SUM"
cat "$SUM"
echo
echo "CSV:    $CSV"
echo "Resumo: $SUM"
