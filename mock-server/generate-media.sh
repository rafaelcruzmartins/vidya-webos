#!/usr/bin/env bash
# Gera os vídeos, legendas e capas usados pelo servidor mock.
# Precisa de ffmpeg com libx264, aac, libvpx-vp9, libopus e drawtext.
#
#   h264/   MP4 H.264 + AAC  -> o que a TV toca (use ao servir o mock para a TV)
#   vp9/    MP4 VP9 + Opus   -> o que o Chromium do Playwright toca (sem codecs proprietários)
#   broken.avi               -> MPEG-4 Part 2 + MP3 em AVI, para exercitar a tela de erro
set -euo pipefail
cd "$(dirname "$0")/media"
mkdir -p h264 vp9 assets
FONT=$(fc-match -f '%{file}' 'DejaVu Sans:bold' 2>/dev/null || true)
DUR=${DUR:-12}
sources=("testsrc=size=640x360:rate=24" "testsrc2=size=640x360:rate=24" "smptebars=size=640x360:rate=24")
freqs=(440 660 880)
for i in 0 1 2; do
  n=$((i + 1))
  text="drawtext=fontfile='${FONT}':text='Clipe ${n} - %{pts\\:hms}':fontsize=40:fontcolor=white:box=1:boxcolor=black@0.6:x=(w-tw)/2:y=h-80"
  ffmpeg -loglevel error -y -f lavfi -i "${sources[$i]}" -f lavfi -i "sine=frequency=${freqs[$i]}:sample_rate=48000" \
    -t "$DUR" -vf "$text" -c:v libx264 -profile:v high -pix_fmt yuv420p -preset veryfast -b:v 300k \
    -c:a aac -b:a 64k -movflags +faststart "h264/clip${n}.mp4"
  ffmpeg -loglevel error -y -f lavfi -i "${sources[$i]}" -f lavfi -i "sine=frequency=${freqs[$i]}:sample_rate=48000" \
    -t "$DUR" -vf "$text" -c:v libvpx-vp9 -b:v 300k -deadline realtime -cpu-used 8 -pix_fmt yuv420p \
    -c:a libopus -b:a 64k -movflags +faststart "vp9/clip${n}.mp4"
done
ffmpeg -loglevel error -y -f lavfi -i "testsrc=size=320x240:rate=24" -f lavfi -i "sine=frequency=300" \
  -t 4 -c:v mpeg4 -c:a libmp3lame broken.avi 2>/dev/null \
  || ffmpeg -loglevel error -y -f lavfi -i "testsrc=size=320x240:rate=24" -t 4 -c:v mpeg4 broken.avi

cover() { # arquivo cor texto
  ffmpeg -loglevel error -y -f lavfi -i "color=c=$2:size=640x360" -frames:v 1 \
    -vf "drawtext=fontfile='${FONT}':text='$3':fontsize=56:fontcolor=white:x=(w-tw)/2:y=(h-th)/2" "assets/$1"
}
cover redes.png '0x1f6feb' 'Redes'
cover foto.png '0x8250df' 'Fotografia'
# Desde o VIDYA 1.5.0 a capa é .avif. Curso A: só o .avif (na TV, que não abre
# AVIF, aparece o nome). Curso B: anuncia .avif, mas só existe o .webp, que o
# app tenta antes.
ffmpeg -loglevel error -y -i assets/redes.png -c:v libaom-av1 -still-picture 1 assets/redes.avif
ffmpeg -loglevel error -y -i assets/foto.png -c:v libwebp assets/foto.webp
rm assets/redes.png assets/foto.png
echo "mídia gerada em $(pwd)"
du -sh h264 vp9 broken.avi assets
