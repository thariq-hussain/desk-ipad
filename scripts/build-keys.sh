#!/bin/bash
# Builds "Desk Keys.app" into ~/Applications and keeps it running. Only the touch bar and trackpad modules need it.
# macOS asks you to allow it (System Settings > Privacy & Security > Accessibility; newer versions may name it otherwise).
# Signed with your Apple Development certificate when there is one, so that permission survives a rebuild.
#   scripts/build-keys.sh          build and start
#   scripts/build-keys.sh remove   stop and delete it
set -euo pipefail
cd "$(dirname "$0")/.."
LABEL=local.desk.keys; ME="gui/$(id -u)"; APP="$HOME/Applications/Desk Keys.app"; PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"; DATA="$PWD/config/data"
if [ "${1:-}" = remove ]; then launchctl bootout "$ME/$LABEL" 2>/dev/null || true; rm -rf "$APP" "$PLIST"; echo "Removed."; exit 0; fi
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
NEW="$TMP/Desk Keys.app"; INFO="$NEW/Contents/Info.plist"
mkdir -p "$NEW/Contents/MacOS" "$NEW/Contents/Resources" "$HOME/Applications" "$HOME/Library/LaunchAgents" "$DATA"
swiftc -O mac/deskkeys.swift -o "$NEW/Contents/MacOS/deskkeys"
mkdir "$TMP/icon.iconset"
for s in 16 32 128 256 512; do sips -z $s $s web/icon-512.png --out "$TMP/icon.iconset/icon_${s}x${s}.png" >/dev/null; sips -z $((s*2)) $((s*2)) web/icon-512.png --out "$TMP/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null; done
iconutil -c icns "$TMP/icon.iconset" -o "$NEW/Contents/Resources/AppIcon.icns"
plutil -create xml1 "$INFO"
put() { plutil -insert "$1" "$2" "$3" "$INFO"; }
put CFBundleIdentifier -string $LABEL; put CFBundleName -string "Desk Keys"; put CFBundleExecutable -string deskkeys; put CFBundleIconFile -string AppIcon
put CFBundlePackageType -string APPL; put CFBundleShortVersionString -string 1.0; put CFBundleVersion -string 1; put LSUIElement -bool true; put LSMinimumSystemVersion -string 14.0
SIGN=$(security find-identity -v -p codesigning | awk '/Apple Development/{print $2; exit}')
codesign --force --options runtime --identifier $LABEL --sign "${SIGN:--}" "$NEW"
[ "${DRY_RUN:-}" = 1 ] && { codesign --verify "$NEW" && plutil -lint "$INFO"; exit 0; }
launchctl bootout "$ME/$LABEL" 2>/dev/null || true
rm -rf "$APP"; mv "$NEW" "$APP"
BAR="$PWD/mac/bar.json"; [ -f config/bar.json ] && BAR="$PWD/config/bar.json"
plutil -create xml1 "$PLIST"
plutil -insert Label -string $LABEL "$PLIST"
plutil -insert ProgramArguments -array "$PLIST"
i=0; for a in "$APP/Contents/MacOS/deskkeys" serve "$DATA/keys.pipe" "$BAR" "$DATA/keys-status.json"; do plutil -insert ProgramArguments.$i -string "$a" "$PLIST"; i=$((i+1)); done
plutil -insert RunAtLoad -bool true "$PLIST"; plutil -insert KeepAlive -bool true "$PLIST"; plutil -insert ProcessType -string Interactive "$PLIST"
launchctl bootstrap "$ME" "$PLIST"
echo "Desk Keys is running. Now allow it in System Settings > Privacy & Security."
