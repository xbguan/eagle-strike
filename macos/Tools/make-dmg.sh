#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p Build Logs
work=$(mktemp -d "$PWD/Build/.package.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
editor=$(awk '/^m_EditorVersion: / {print $2; exit}' ProjectSettings/ProjectVersion.txt)
EAGLE_BUILD_DIR="$work/player" "/Applications/Unity/Hub/Editor/$editor/Unity.app/Contents/MacOS/Unity" \
  -batchmode -nographics -quit -buildTarget StandaloneOSX -projectPath "$PWD" \
  -executeMethod NativeBuild.Build -logFile "$PWD/Logs/NativeBuild.log"

mkdir "$work/image"
mv "$work/player/Eagle Strike.app" "$work/image/"
codesign --verify --strict --deep "$work/image/Eagle Strike.app"
ln -s /Applications "$work/image/Applications"
hdiutil create -srcfolder "$work/image" -volname "Eagle Strike" -format UDZO -fs HFS+ "$work/Eagle Strike.dmg"
hdiutil verify "$work/Eagle Strike.dmg"
mv -f "$work/Eagle Strike.dmg" "Build/Eagle Strike.dmg"
