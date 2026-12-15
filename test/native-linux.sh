#!/usr/bin/env bash
# Run under an isolated X11 display: xvfb-run -a bash test/native-linux.sh <binary>
set -euo pipefail
export NO_AT_BRIDGE=1
log=$(mktemp)
pid=''
cleanup() {
  if [[ -n $pid ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  rm -f -- "$log"
}
trap cleanup EXIT
"$1" >"$log" 2>&1 &
pid=$!
for ((i=0; i<60; i++)); do
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  # Only the loaded frontend sets the translated window title, after the
  # initial typed GetState/Language calls. A blank native shell won't pass.
  if xwininfo -root -tree | grep 'VoiceMorph ·' ; then
    echo 'VoiceMorph native window and initial typed calls OK'
    exit 0
  fi
  sleep 0.5
done
cat "$log" >&2
exit 1
