#!/bin/sh
# Make musync-nas.zip: the finished app and server, ready to run on a NAS without building.
# Given a connected Musync folder, such as /Volumes/docker/musync, update the app there instead.
# The old app is kept beside it, and compose.yaml is left alone.
set -e
cd "$(dirname "$0")/.."
project=$PWD
npm run build
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
app="$work/musync/app"
mkdir -p "$app/server"
cp package.json package-lock.json "$app/"
cp server/package.json "$app/server/"
(cd "$app" && npm ci --omit=dev --workspace server --ignore-scripts --no-bin-links)
rm -rf "$app/node_modules/@musync"
cp -R server/src "$app/server/src"
rm -f "$app"/server/src/*.test.ts
mkdir -p "$app/src/lib"
cp src/lib/tags.ts "$app/src/lib/"
cp -R dist "$app/dist"
# The sample settings, so the zip can be shared. Your own are in compose.local.yaml, which Git ignores.
cp compose.yaml "$work/musync/compose.yaml"
find "$work" -name .DS_Store -delete
if [ -n "$1" ]; then
  [ -f "$1/compose.yaml" ] && [ -d "$1/app" ] || { echo "$1 is not a Musync folder"; exit 1; }
  rm -rf "$1/app-new"
  cp -RX "$app" "$1/app-new"
  diff -r "$app" "$1/app-new"
  old="app-backup-$(date +%Y%m%d-%H%M%S)"
  mv "$1/app" "$1/$old"
  mv "$1/app-new" "$1/app"
  echo "Updated $1/app. The old version is in $old. Restart the project to use it."
  exit 0
fi
rm -f musync-nas.zip
(cd "$work" && zip -qrX "$project/musync-nas.zip" musync)
echo "Created musync-nas.zip with the sample compose.yaml"
