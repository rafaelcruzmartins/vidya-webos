# Funções compartilhadas por audit-media.sh e fix-media.sh (use com "source").
# Classifica um arquivo de vídeo quanto à reprodução na LG OLED65A1 (webOS 6).
#
# Suportado no A1: contêiner MP4/MOV/MKV/WebM; vídeo H.264 (8 bits), HEVC,
# VP9, AV1; áudio AAC, AC3, E-AC3 (e MP3). DTS NÃO é suportado.

# Extensões que o VIDYA indexa como aula de vídeo (VIDEO_EXT no servidor).
MEDIA_EXTS=${MEDIA_EXTS:-"mp4 mkv avi mov"}

# probe <arquivo> -> define PROBE_OK, CONTAINER, VCODEC, VPROFILE, VPIXFMT,
# ACODECS (lista separada por "+", na ordem das faixas), ACHANNELS (da 1ª faixa),
# ACHANNELS_ALL (canais de cada faixa, separados por "+")
probe() {
  local out
  PROBE_OK=0 CONTAINER="" VCODEC="" VPROFILE="" VPIXFMT="" ACODECS="" ACHANNELS="" ACHANNELS_ALL=""
  out=$(ffprobe -v error -show_entries format=format_name:stream=codec_type,codec_name,profile,pix_fmt,channels \
    -of compact=p=0 -- "$1" 2>/dev/null) || return 1
  [ -n "$out" ] || return 1
  PROBE_OK=1
  local line kv key val ctype cname cprof cpix cch
  while IFS= read -r line; do
    case "$line" in
      format_name=*) CONTAINER=${line#format_name=}; continue ;;
    esac
    ctype="" cname="" cprof="" cpix="" cch=""
    IFS='|' read -ra kv <<<"$line"
    for item in "${kv[@]}"; do
      key=${item%%=*} val=${item#*=}
      case "$key" in
        codec_type) ctype=$val ;; codec_name) cname=$val ;; profile) cprof=$val ;;
        pix_fmt) cpix=$val ;; channels) cch=$val ;;
      esac
    done
    if [ "$ctype" = video ] && [ -z "$VCODEC" ] && [ "$cname" != mjpeg ] && [ "$cname" != png ]; then
      VCODEC=$cname VPROFILE=$cprof VPIXFMT=$cpix
    elif [ "$ctype" = audio ]; then
      [ -z "$ACODECS" ] && ACHANNELS=$cch
      ACODECS=${ACODECS:+$ACODECS+}$cname
      ACHANNELS_ALL=${ACHANNELS_ALL:+$ACHANNELS_ALL+}${cch:-2}
    fi
  done <<<"$out"
  return 0
}

# classify -> define STATUS (OK | INCERTO | INCOMPATIVEL), REASON, e as
# ações para fix-media: FIX_VIDEO (copy|encode) e FIX_AUDIO (copy|encode|none)
classify() {
  local reasons=() worst=0 a
  bump() { [ "$1" -gt "$worst" ] && worst=$1; reasons+=("$2"); }
  FIX_VIDEO=copy FIX_AUDIO=copy

  if [ "$PROBE_OK" != 1 ]; then
    STATUS=INCOMPATIVEL REASON="ffprobe não leu o arquivo (corrompido?)" FIX_VIDEO=none FIX_AUDIO=none
    return
  fi

  case "$CONTAINER" in
    *mp4*|*mov*|*matroska*|*webm*) ;;
    avi) bump 1 "contêiner AVI (incerto na TV)" ;;
    *) bump 1 "contêiner $CONTAINER (incerto na TV)" ;;
  esac

  case "$VCODEC" in
    h264)
      case "$VPROFILE $VPIXFMT" in
        *10*|*422*|*444*) bump 2 "H.264 10 bits/4:2:2 ($VPROFILE, $VPIXFMT) não decodifica na TV"; FIX_VIDEO=encode ;;
      esac ;;
    hevc|vp9|av1) ;;
    "") bump 2 "sem faixa de vídeo"; FIX_VIDEO=none ;;
    mpeg4|msmpeg4v3|msmpeg4v2|mpeg2video|mpeg1video|vc1|wmv3|vp8)
      bump 1 "vídeo $VCODEC (codec antigo, incerto)"; FIX_VIDEO=encode ;;
    *) bump 2 "vídeo $VCODEC não suportado"; FIX_VIDEO=encode ;;
  esac

  if [ -z "$ACODECS" ]; then
    FIX_AUDIO=none
  else
    local need_audio=0 track=0 sev
    IFS='+' read -ra all <<<"$ACODECS"
    for a in "${all[@]}"; do
      track=$((track + 1))
      # A TV toca a 1ª faixa. DTS/TrueHD só numa faixa secundária é aviso, não bloqueio.
      if [ $track -eq 1 ]; then sev=2; else sev=1; fi
      case "$a" in
        aac|ac3|eac3|mp3) ;;
        dts) bump $sev "áudio DTS na faixa $track (não suportado no A1)"; need_audio=1 ;;
        truehd|mlp) bump $sev "áudio TrueHD na faixa $track (não suportado)"; need_audio=1 ;;
        opus|vorbis|flac|mp2|pcm_*|wmav2|wmapro) bump 1 "áudio $a na faixa $track (incerto)"; need_audio=1 ;;
        *) bump 1 "áudio $a na faixa $track (desconhecido)"; need_audio=1 ;;
      esac
    done
    [ "$need_audio" = 1 ] && FIX_AUDIO=encode
  fi

  case $worst in
    0) STATUS=OK ;;
    1) STATUS=INCERTO ;;
    *) STATUS=INCOMPATIVEL ;;
  esac
  REASON=""
  local r
  for r in "${reasons[@]}"; do REASON=${REASON:+$REASON; }$r; done
}

# find_media <pasta> -> lista NUL-separada dos arquivos com extensão de vídeo
find_media() {
  local args=() e first=1
  for e in $MEDIA_EXTS; do
    [ $first = 1 ] || args+=(-o)
    args+=(-iname "*.$e")
    first=0
  done
  find "$1" -type f \( "${args[@]}" \) -not -name "*.tv.mp4" -print0 | sort -z
}

csv_quote() { local s=${1//\"/\"\"}; printf '"%s"' "$s"; }
