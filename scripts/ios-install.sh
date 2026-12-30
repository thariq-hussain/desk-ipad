#!/bin/bash
# Builds the Desk app and installs it on the iPad or iPhone connected to this Mac. Needs Xcode with your Apple ID added
# (Xcode > Settings > Accounts) and ios/Local.xcconfig with your team and bundle id (see ios/Local.example.xcconfig).
# A free Apple ID signs the app for 7 days; run this again to renew it. Pairing and settings survive a reinstall.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f ios/Local.xcconfig ] || { echo "Copy ios/Local.example.xcconfig to ios/Local.xcconfig and fill it in first."; exit 1; }
BUNDLE=$(sed -nE 's/^ *DESK_BUNDLE_ID *= *([A-Za-z0-9.-]+).*/\1/p' ios/Local.xcconfig | tail -1)
[ -n "$BUNDLE" ] && [ "$BUNDLE" != com.example.desk ] || { echo "Set DESK_BUNDLE_ID in ios/Local.xcconfig to a name of your own."; exit 1; }
JSON=$(mktemp); trap 'rm -f "$JSON"' EXIT
xcrun devicectl list devices --json-output "$JSON" >/dev/null 2>&1 || { echo "Xcode could not list devices. Open Xcode once, then try again."; exit 1; }
DEVICE="${DEVICE:-$(node -e '
  const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).result.devices.filter((x) => ["iPad", "iPhone"].includes(x.hardwareProperties?.deviceType) && x.hardwareProperties?.reality === "physical" && x.connectionProperties?.tunnelState !== "unavailable");
  if (d.length > 1) console.error("More than one device is connected. Set DEVICE=<identifier>:\n" + d.map((x) => `  ${x.hardwareProperties.udid}  ${x.deviceProperties.name}`).join("\n"));
  if (d.length === 1) console.log(d[0].hardwareProperties.udid);' "$JSON")}"
[ -n "$DEVICE" ] || { echo "Connect one iPad or iPhone, unlock it and tap Trust."; exit 1; }
OUT="${DERIVED:-$PWD/build/ios}"
xcodebuild -project ios/Desk.xcodeproj -scheme Desk -configuration Release -destination "id=$DEVICE" -derivedDataPath "$OUT" -allowProvisioningUpdates -allowProvisioningDeviceRegistration -quiet build
xcrun devicectl device install app --device "$DEVICE" "$OUT/Build/Products/Release-iphoneos/Desk.app" >/dev/null
mkdir -p config/data && date +%s > config/data/installed-at
xcrun devicectl device process launch --device "$DEVICE" --terminate-existing "$BUNDLE" >/dev/null 2>&1 || echo "Installed. On the device, trust yourself once: Settings > General > VPN & Device Management."
echo "Desk is on your device."
