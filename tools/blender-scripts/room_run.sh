#!/usr/bin/env bash
# room_run.sh <script.py> [draft] - run one room script in Blender, at most two Blender bakes at once on this machine
# (a lock directory per slot; waits for a free slot). draft: 512 px, 24 samples (layout checks, about a minute).
# Writes world/rooms/<id>/room.glb + baked.webp and .claude/shots/rooms/<id>-blender.png (the orbit view, unlit).
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="/c/Users/C29Oscar.Basaula/flight-portfolio"
BLENDER="$REPO/tools/blender/blender-4.5.17-windows-x64/blender.exe"
LOCK="$REPO/.claude/blender.lock"
script="$1"; mode="${2:-}"
slot=""
while [ -z "$slot" ]; do
  for n in 1 2; do
    if mkdir "$LOCK.$n" 2>/dev/null; then slot="$LOCK.$n"; break; fi
  done
  [ -z "$slot" ] && sleep 20
done
trap 'rmdir "$slot" 2>/dev/null' EXIT
echo "slot $slot"
export ROOM_PREVIEW=1
[ "$mode" = "draft" ] && export ROOM_DRAFT=1
"$BLENDER" -b --factory-startup -P "$HERE/$script" 2>&1 | grep -E "^ROOM|Error|error|Traceback|File \"|line [0-9]+" | grep -v "^Fra:"
