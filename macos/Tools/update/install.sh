#!/bin/bash
# Embed the complete, signed framework (including XPC services and symlinks).
set -euo pipefail
export LC_ALL=C
tools=$(cd "$(dirname "$0")" && pwd)
contents="$1/Contents"
frameworks="$contents/Frameworks"
lib="$contents/PlugIns/libEagleUpdate.dylib"
info="$contents/Info.plist"
mkdir -p "$frameworks" "$contents/PlugIns"
tar -xzf "$tools/Sparkle/Sparkle-2.10.1.tar.gz" -C "$frameworks"
codesign --verify --deep --strict "$frameworks/Sparkle.framework"
cp "$tools/Sparkle/LICENSE" "$contents/Resources/Sparkle-LICENSE.txt"
clang -fobjc-arc -fblocks -O2 -dynamiclib -arch x86_64 -arch arm64 -mmacosx-version-min=12.0 \
  -F "$frameworks" -framework Sparkle -framework AppKit -framework Foundation \
  -Wl,-rpath,@loader_path/../Frameworks -Wl,-install_name,@rpath/libEagleUpdate.dylib \
  "$tools/EagleUpdate.m" -o "$lib"
codesign --force --sign - --timestamp=none "$lib"

version=$(plutil -extract CFBundleShortVersionString raw "$info")
plutil -replace CFBundleVersion -string "$version" "$info"
plutil -replace SUFeedURL -string "https://pub-1e1f545f77e94eeb85f73105f3c895ca.r2.dev/appcast.xml" "$info"
plutil -replace SUPublicEDKey -string "$(cat "$tools/public-ed25519.txt")" "$info"
plutil -replace SUEnableAutomaticChecks -bool NO "$info"
plutil -replace SUAutomaticallyUpdate -bool NO "$info"
plutil -replace SUVerifyUpdateBeforeExtraction -bool YES "$info"
plutil -replace SURequireSignedFeed -bool YES "$info"
