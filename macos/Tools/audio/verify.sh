#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
sdk="${UNITY_SCRIPTING:-/Applications/Unity/Hub/Editor/6000.3.31f1/Unity.app/Contents/Resources/Scripting}"
mono="$sdk/MonoBleedingEdge/bin/mono"
csc="$sdk/MonoBleedingEdge/lib/mono/4.5/csc.exe"
target=$(mktemp -d Tools/audio/check.XXXXXX)
trap 'rm -f "$target/test.exe"; rmdir "$target"' EXIT
"$mono" "$csc" -nologo -optimize+ -out:"$target/test.exe" \
  -r:"$sdk"/MonoBleedingEdge/lib/mono/4.5/Facades/netstandard.dll \
  -r:"$sdk"/Managed/UnityEngine/UnityEngine.CoreModule.dll \
  -r:"$sdk"/Managed/UnityEngine/UnityEngine.AudioModule.dll \
  Assets/Audio/*.cs Tools/audio/Verify.cs
"$mono" "$target/test.exe"
