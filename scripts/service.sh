#!/bin/bash
# Keeps the helper running: starts it now, at login, and again if it stops.
#   scripts/service.sh install | restart | status | remove
set -euo pipefail
cd "$(dirname "$0")/.."
LABEL=local.desk.helper; PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"; LOG="$HOME/Library/Logs/desk-helper.log"; ME="gui/$(id -u)"
case "${1:-}" in
  install)
    NODE=$(command -v node) || { echo "Node 22 or newer is needed: https://nodejs.org"; exit 1; }
    [ "${DRY_RUN:-}" = 1 ] && { PLIST=$(mktemp); trap 'rm -f "$PLIST"' EXIT; }
    mkdir -p "$HOME/Library/LaunchAgents"
    plutil -create xml1 "$PLIST"
    plutil -insert Label -string "$LABEL" "$PLIST"
    plutil -insert ProgramArguments -array "$PLIST"
    plutil -insert ProgramArguments.0 -string "$NODE" "$PLIST"
    plutil -insert ProgramArguments.1 -string "$PWD/helper/server.js" "$PLIST"
    plutil -insert WorkingDirectory -string "$PWD" "$PLIST"
    plutil -insert RunAtLoad -bool true "$PLIST"
    plutil -insert KeepAlive -bool true "$PLIST"
    plutil -insert ThrottleInterval -integer 10 "$PLIST"
    plutil -insert StandardOutPath -string "$LOG" "$PLIST"
    plutil -insert StandardErrorPath -string "$LOG" "$PLIST"
    [ "${DRY_RUN:-}" = 1 ] && { plutil -lint "$PLIST"; exit 0; }
    launchctl bootout "$ME/$LABEL" 2>/dev/null || true
    launchctl bootstrap "$ME" "$PLIST"
    echo "The helper is running. Your pairing code: cat config/data/pairing-code.txt" ;;
  restart) launchctl kickstart -k "$ME/$LABEL" && echo "Restarted." ;;
  status) launchctl print "$ME/$LABEL" 2>/dev/null | grep -E '^\s+(state|pid) =' || echo "Not installed."; tail -5 "$LOG" 2>/dev/null || true ;;
  remove) launchctl bootout "$ME/$LABEL" 2>/dev/null || true; rm -f "$PLIST"; echo "Removed. Your settings in config/ are untouched." ;;
  *) echo "Usage: scripts/service.sh install | restart | status | remove"; exit 1 ;;
esac
