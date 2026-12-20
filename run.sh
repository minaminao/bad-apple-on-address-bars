#!/bin/sh
set -eu

launch() {
  base=${1:-https://bad.jerky.dev/2x/}
  case "$base" in
    https://*/|http://127.0.0.1:*/|http://localhost:*/|http://'[::1]':*/|http://'[::1]'/) ;;
    *) echo 'Use an HTTPS or localhost URL ending in /.' >&2; exit 1 ;;
  esac
  dir=$(mktemp -d "${TMPDIR:-/tmp}/address-bars.XXXXXXXX")
  trap 'rm -f "$dir/windows.applescript" "$dir/stop"; rmdir "$dir"' EXIT
  curl -gfsS --max-time 30 "${base}windows.applescript" -o "$dir/windows.applescript"
  echo 'Opening 24 Chrome Guest windows. Press Esc or Ctrl+C to exit.'
  trap ': > "$dir/stop"' INT HUP TERM
  (trap '' INT HUP TERM; exec osascript "$dir/windows.applescript" "$base" "$dir/stop") &
  pid=$!
  wait "$pid" || {
    status=$?
    if [ -f "$dir/stop" ]; then wait "$pid"; else return "$status"; fi
  }
}

launch "$@"
