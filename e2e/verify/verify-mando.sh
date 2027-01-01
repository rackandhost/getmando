#!/usr/bin/env bash
# Throwaway Mando instance for verification: production build, real sidecar, and serve.mjs standing
# in for nginx. Scratch lives in $TMPDIR/mando-verify/<run>, evidence in <app>/.verify/<run>.
# CI runs `all`; a person or an agent runs `launch`, `run` and `stop`.
set -euo pipefail

HARNESS_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SELF="$HARNESS_DIR/$(basename "${BASH_SOURCE[0]}")"
APP_DIR=$(cd "$HARNESS_DIR/../.." && pwd)
RUN_ROOT="${TMPDIR:-/tmp}/mando-verify"
EVIDENCE_ROOT="$APP_DIR/.verify"

die() { echo "verify-mando: $*" >&2; exit 1; }

usage() {
  die 'usage: verify-mando.sh all [--dist <dir>] [<evidence dir>]
       verify-mando.sh launch [--no-token] [--no-config] [--demo] [--dist <dir>]
       verify-mando.sh doctor <run> | run <run> <scenario.mjs> | stop <run>'
}

load() {
  [[ -n ${1:-} ]] || usage
  RUN_DIR="$RUN_ROOT/$1"
  [[ -f $RUN_DIR/run.env ]] || die "no such run: $1"
  # shellcheck disable=SC1091
  source "$RUN_DIR/run.env"
}

# The body of a 2xx answer, or a non-zero exit.
get() {
  node -e 'fetch(process.argv[1]).then(async (r) => { if (!r.ok) process.exit(1); process.stdout.write(await r.text()); }).catch(() => process.exit(1))' "$1"
}

# True only for a process this run started: PIDs get reused, the marker argument does not.
alive() {
  [[ -r $RUN_DIR/$1.pid ]] || return 1
  local pid
  pid=$(<"$RUN_DIR/$1.pid")
  [[ -r /proc/$pid/cmdline ]] && tr '\0' '\n' <"/proc/$pid/cmdline" | grep -qxF -- "--verify-run=$RUN_ID"
}

kill_ours() {
  local name
  for name in web sidecar; do
    if alive "$name"; then
      kill "$(<"$RUN_DIR/$name.pid")"
      for _ in {1..50}; do alive "$name" || break; sleep 0.1; done
    fi
  done
}

reset_config() {
  mkdir -p "$RUN_DIR/config"
  rm -rf "$RUN_DIR"/config/dashboard.yaml* "$RUN_DIR"/config/backups
  if [[ $CONFIG_MODE == seed ]]; then cp "$RUN_DIR/seed.yaml" "$RUN_DIR/config/dashboard.yaml"; fi
}

build() {
  if ! (cd "$APP_DIR" && npm run build -- --configuration production --output-path "$1") \
    >"$1.log" 2>&1; then
    tail -n 30 "$1.log" >&2
    die "build failed, full log: $1.log"
  fi
}

launch() {
  local TOKEN=verify-token CONFIG_MODE=seed DEMO=false dist=
  while (($#)); do
    case $1 in
      --no-token) TOKEN= ;;
      --no-config) CONFIG_MODE=none ;;
      --demo) DEMO=true ;;
      --dist) dist=$(cd "${2:?--dist needs a directory}" && pwd); shift ;;
      *) usage ;;
    esac
    shift
  done
  [[ -d $APP_DIR/node_modules && -d $APP_DIR/server/node_modules ]] ||
    die "dependencies missing: run 'npm install' and 'npm --prefix server install' in $APP_DIR"
  local CHROMIUM=${PLAYWRIGHT_CHROMIUM_PATH:-$(command -v chromium || command -v chromium-browser ||
    (cd "$APP_DIR" && node -p "require('@playwright/test').chromium.executablePath()"))}

  RUN_ID=$(date +%Y%m%d-%H%M%S)-$$
  RUN_DIR="$RUN_ROOT/$RUN_ID"
  mkdir -p "$RUN_DIR" "$EVIDENCE_ROOT/$RUN_ID"
  echo '*' >"$EVIDENCE_ROOT/.gitignore"

  # The stamp is what `doctor` compares the sources with: taken before the build, so a source edited
  # while it runs counts as stale, or taken from the build that was handed over.
  if [[ $dist ]]; then
    mkdir -p "$RUN_DIR/dist"
    cp -r "$dist/browser" "$RUN_DIR/dist/"
    touch -r "$dist/browser/index.html" "$RUN_DIR/built"
  else
    touch "$RUN_DIR/built"
    build "$RUN_DIR/dist"
  fi
  # public/config/ holds the developer's personal dashboard; the build copies it, this run must not.
  rm -rf "$RUN_DIR/dist/browser/config"

  local APP_PORT API_PORT
  read -r APP_PORT API_PORT < <(node -e '
    const net = require("node:net");
    const open = () => new Promise((done) => { const s = net.createServer().listen(0, "127.0.0.1", () => done(s)); });
    Promise.all([open(), open()]).then((all) => { console.log(all.map((s) => s.address().port).join(" ")); all.forEach((s) => s.close()); });
  ')
  sed -e "s#__APP__#http://127.0.0.1:$APP_PORT#g" -e "s#__API__#http://127.0.0.1:$API_PORT#g" \
    "$HARNESS_DIR/seed.yaml" >"$RUN_DIR/seed.yaml"
  declare -p RUN_ID TOKEN CONFIG_MODE DEMO CHROMIUM APP_PORT API_PORT | sed 's/^declare -- //' >"$RUN_DIR/run.env"
  reset_config

  # Kill first: under `set -e` a failing command here would skip the ones after it.
  trap 'kill_ours; tail -n 20 "$RUN_DIR"/*.log >&2' EXIT
  cd "$APP_DIR"
  CONFIG_WRITE_TOKEN="$TOKEN" CONFIG_PATH="$RUN_DIR/config/dashboard.yaml" PORT="$API_PORT" \
    HOST=127.0.0.1 STATUS_CHECK_INTERVAL_MS=2000 DEMO_MODE="$DEMO" \
    setsid node --import "$APP_DIR/server/node_modules/tsx/dist/loader.mjs" server/src/index.ts \
    "--verify-run=$RUN_ID" >"$RUN_DIR/sidecar.log" 2>&1 </dev/null &
  echo $! >"$RUN_DIR/sidecar.pid"
  setsid node "$HARNESS_DIR/serve.mjs" "$RUN_DIR/dist/browser" "$APP_PORT" "$API_PORT" \
    "$RUN_DIR/config/dashboard.yaml" "--verify-run=$RUN_ID" >"$RUN_DIR/web.log" 2>&1 </dev/null &
  echo $! >"$RUN_DIR/web.pid"

  local ready=
  for _ in {1..150}; do
    if get "http://127.0.0.1:$APP_PORT/api/capabilities" >/dev/null; then ready=1; break; fi
    sleep 0.2
  done
  [[ $ready ]] || die 'instance did not answer within 30 s'
  trap - EXIT
  printf 'RUN=%s\nURL=http://127.0.0.1:%s\n' "$RUN_ID" "$APP_PORT"
}

doctor() {
  load "${1:-}"
  local url="http://127.0.0.1:$APP_PORT" failed=0 write=false stale
  [[ $TOKEN && $DEMO == false ]] && write=true

  check() {
    if "${@:2}" >/dev/null 2>&1; then echo "ok    $1"; else echo "FAIL  $1"; failed=1; fi
  }
  check 'sidecar process is ours' alive sidecar
  check 'web process is ours' alive web
  check "port $APP_PORT serves this run" test "$(get "$url/__verify")" = "$RUN_ID"
  check "sidecar reports write=$write" grep -q "\"write\":$write," <<<"$(get "$url/api/capabilities")"
  check "sidecar reports demo=$DEMO" grep -q "\"demo\":$DEMO}" <<<"$(get "$url/api/capabilities")"
  check 'chromium is executable' test -x "$CHROMIUM"
  stale=$(cd "$APP_DIR" && find src server/src public angular.json package.json tsconfig*.json \
    -type f -newer "$RUN_DIR/built" -not -path 'public/config/*')
  check 'build is newer than the sources' test -z "$stale"
  if [[ $stale ]]; then echo "      changed since the build: $(head -3 <<<"$stale" | tr '\n' ' ')"; fi
  return "$failed"
}

run() {
  load "${1:-}"
  local scenario=${2:-} name
  [[ $scenario ]] || usage
  [[ -f $scenario ]] || scenario="$HARNESS_DIR/$scenario"
  [[ -f $scenario ]] || die "no such scenario: ${2}"
  name=$(basename "$scenario" .mjs)
  exec 9>"$RUN_DIR/lock"
  flock -n 9 || die "run $RUN_ID is already being driven"
  alive web && alive sidecar || die "instance is down: run doctor, then stop and launch again"
  reset_config
  VERIFY_URL="http://127.0.0.1:$APP_PORT" VERIFY_CONFIG="$RUN_DIR/config/dashboard.yaml" \
    VERIFY_TOKEN="$TOKEN" PLAYWRIGHT_CHROMIUM_PATH="$CHROMIUM" \
    VERIFY_EVIDENCE="${VERIFY_EVIDENCE:-$EVIDENCE_ROOT/$RUN_ID/$name-$(date +%H%M%S)}" \
    node "$HARNESS_DIR/drive.mjs" "$scenario"
}

stop() {
  load "${1:-}"
  kill_ours
  mkdir -p "$EVIDENCE_ROOT/$RUN_ID"
  cp "$RUN_DIR"/{sidecar,web}.log "$EVIDENCE_ROOT/$RUN_ID/"
  if [[ -f $RUN_DIR/dist.log ]]; then cp "$RUN_DIR/dist.log" "$EVIDENCE_ROOT/$RUN_ID/build.log"; fi
  rm -rf "$RUN_DIR"
  echo "stopped $RUN_ID; evidence kept in $EVIDENCE_ROOT/$RUN_ID"
}

# Every shipped scenario, each in an instance launched the way its `// launch:` first line asks.
# One folder per scenario under the evidence directory; it stays empty if the scenario never ran.
all() {
  local dist= out="$EVIDENCE_ROOT/all"
  while (($#)); do
    case $1 in
      --dist) dist=${2:?--dist needs a directory}; shift ;;
      -*) usage ;;
      *) out=$1 ;;
    esac
    shift
  done
  if [[ -d $out ]]; then
    [[ -z $(ls -A "$out") || -f $out/.verify-all ]] || die "refusing to empty $out: not made by 'all'"
    rm -rf "$out"
  fi
  mkdir -p "$out" "$RUN_ROOT"
  out=$(cd "$out" && pwd)
  touch "$out/.verify-all"

  local scenario first mode
  local -A modes=()
  for scenario in "$HARNESS_DIR"/scenarios/*.mjs; do
    mkdir "$out/$(basename "$scenario" .mjs)"
    IFS= read -r first <"$scenario" || true
    mode=default
    if [[ $first == '// launch: '* ]]; then mode=${first#'// launch: '}; fi
    modes[$mode]+="$scenario"$'\n'
  done

  # One build for every launch mode.
  local built=
  if [[ ! $dist ]]; then
    built=$(mktemp -d "$RUN_ROOT/build.XXXXXX")
    build "$built/dist"
    dist="$built/dist"
  fi

  local launched id failed=0
  local -a flags
  for mode in "${!modes[@]}"; do
    flags=()
    if [[ $mode != default ]]; then read -ra flags <<<"$mode"; fi
    if ! launched=$("$SELF" launch "${flags[@]}" --dist "$dist"); then
      failed=1
      continue
    fi
    id=$(sed -n 's/^RUN=//p' <<<"$launched")
    while IFS= read -r scenario; do
      [[ $scenario ]] || continue
      VERIFY_EVIDENCE="$out/$(basename "$scenario" .mjs)" "$SELF" run "$id" "$scenario" || failed=1
    done <<<"${modes[$mode]}"
    "$SELF" stop "$id" >/dev/null
    mv "$EVIDENCE_ROOT/$id" "$out/_logs-$id"
  done
  if [[ $built ]]; then rm -rf "$built"; fi
  echo "evidence: $out"
  return "$failed"
}

case ${1:-} in
  all | launch | doctor | run | stop) "$@" ;;
  *) usage ;;
esac
