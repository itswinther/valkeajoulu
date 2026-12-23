#!/usr/bin/env bash
# One command that says whether the project works. Last line: PASS or FAIL. What it could not check, it lists.
# Needs Node 22 or later, `npm ci`, Python 3.10 or later (standard library only), and Microsoft Edge for the page check.
set -u
cd "$(dirname "$0")"
log="$(mktemp)"; trap 'rm -f "$log"' EXIT
fail=0; skipped=""
step() { # a step that exits 3 was skipped, and its last line says why
  local name="$1" rc=0; shift
  "$@" >"$log" 2>&1 || rc=$?
  case "$rc" in
    0) echo "ok    $name";;
    3) echo "skip  $name: $(tail -n 1 "$log")"; skipped="$skipped$name; ";;
    *) echo "FAIL  $name"; tail -n 15 "$log" | sed 's/^/      /'; fail=1;;
  esac
}
py=()
for c in python3 python "py -3"; do
  # shellcheck disable=SC2086
  if $c -c 'import sys; sys.exit(sys.version_info < (3, 10))' >/dev/null 2>&1; then read -r -a py <<< "$c"; break; fi
done
[ ${#py[@]} -gt 0 ] && command -v node >/dev/null && [ -d node_modules ] || { echo "FAIL  needs Node, Python 3.10 or later, and npm ci"; echo FAIL; exit 1; }

step "snow data: 182 years, station 100971, a missing reading stays missing" "${py[@]}" pipeline/check_fmi.py
step "white Christmases: counted again from the station's raw values" "${py[@]}" eval/check_decade.py
step "README and evidence: every count matches the data" "${py[@]}" eval/check_numbers.py
for t in snow year-note museum-photo today photo-view year-tone; do
  if [ -f "web/tests/$t.test.mjs" ]; then step "unit tests: $t" node "web/tests/$t.test.mjs"; fi
done
step "the site builds" npm run --silent build
step "year log: one anonymous row, limits, daily cap" node worker/test/run.mjs
scene() { if [ -d web/public/splats/today ]; then node web/scripts/fetch-scene.mjs --check; else echo "not in git, get it with npm run fetch:scene"; return 3; fi; }
step "3D scene files, against their checksums" scene
step "the page on a phone's screen: year in, answer out" node web/tests/page.mjs

[ -z "$skipped" ] || echo "not checked: ${skipped%; }"
if [ "$fail" -eq 0 ]; then echo PASS; else echo FAIL; exit 1; fi
