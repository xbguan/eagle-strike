#!/bin/bash
# Only the release Mac needs the private key. Never export it into the build.
set -euo pipefail
export LC_ALL=C
if [[ $# != 4 ]]; then
  echo "usage: bash Tools/update/feed.sh <archive.dmg> <version> <archive-url> <appcast.xml>" >&2
  exit 2
fi
dmg=$1
version=$2
url=$3
feed=$4
tools=$(cd "$(dirname "$0")" && pwd)
account=com.reefstrike.eagle.update
[[ -s "$dmg" && "$dmg" == *.dmg && "$feed" == *.xml && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
# Only the production bucket or an isolated local installation test.
if ! [[ "$url" =~ ^(https://pub-1e1f545f77e94eeb85f73105f3c895ca\.r2\.dev|http://127\.0\.0\.1:[0-9]+)/[a-zA-Z0-9./_%+-]+\.dmg$ ]]; then
  echo "Expected a versioned R2 URL or a loopback test URL" >&2
  exit 2
fi
if [[ "$("$tools/Sparkle/generate_keys" --account "$account" -p)" != "$(cat "$tools/public-ed25519.txt")" ]]; then
  echo "Missing or mismatched Eagle Strike update key in the login keychain" >&2
  exit 1
fi
sign() { "$tools/Sparkle/sign_update" --account "$account" "$@"; }
signature=$(sign -p "$dmg")
sign --verify "$dmg" "$signature"
size=$(stat -f%z "$dmg")
dir=$(mktemp -d "$(dirname "$feed")/.feed.XXXXXXXX")
trap 'rm -rf -- "$dir"' EXIT
cat > "$dir/appcast.xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle" version="2.0">
  <channel>
    <title>Eagle Strike</title>
    <item>
      <title>鹰翼突袭 $version</title>
      <pubDate>$(date -u '+%a, %d %b %Y %H:%M:%S +0000')</pubDate>
      <sparkle:version>$version</sparkle:version>
      <sparkle:shortVersionString>$version</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>12.0</sparkle:minimumSystemVersion>
      <enclosure url="$url" length="$size" type="application/octet-stream" sparkle:edSignature="$signature"/>
    </item>
  </channel>
</rss>
XML
sign "$dir/appcast.xml"
sign --verify "$dir/appcast.xml"
mv "$dir/appcast.xml" "$feed"
