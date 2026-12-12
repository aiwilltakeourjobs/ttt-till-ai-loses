#!/bin/sh
# Encode the preview-video frames into the MP4s for the CrazyGames listing.
#
#   1. npm run dev, then open (each in turn, wait for window.videoDone):
#        /?capture=video&concept=final&w=1920&h=1080&set=landscape
#        /?capture=video&concept=final&w=1080&h=1620&set=portrait
#      The dev-only director (src/capture/Director.js) saves 30 fps PNG frames, the cover first,
#      to videos/frames/<set>/ (gitignored).
#   2. sh tools/video/encode.sh   ->   videos/preview-landscape.mp4, videos/preview-portrait.mp4
#
# H.264, yuv420p, 30 fps, no audio track, faststart; the frames are used as they are (no speed-up).
set -e
cd "$(dirname "$0")/../.."
FFMPEG="${FFMPEG:-ffmpeg}"
for set in landscape portrait; do
  dir="videos/frames/$set"
  [ -f "$dir/f00000.png" ] || { echo "no frames in $dir: capture first"; exit 1; }
  "$FFMPEG" -y -loglevel error -framerate 30 -i "$dir/f%05d.png" \
    -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high -r 30 \
    -an -movflags +faststart "videos/preview-$set.mp4"
  echo "videos/preview-$set.mp4"
done
