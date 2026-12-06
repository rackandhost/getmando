#!/usr/bin/env bash
# Regenerates the screenshot baselines in the same image the `browser` CI job runs in, so they match
# CI's rendering. The repository is copied inside the container (nothing in the working tree is
# touched except `e2e/__screenshots__`). Needs docker or podman with a `docker` command.
#
#   npm run test:e2e:update:docker            regenerate the baselines
#   npm run test:e2e:update:docker -- --check compare with them in that image, changing nothing
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
IMAGE="$(sed -n 's/^ *image: *\(mcr.microsoft.com\/playwright:[^ ]*\).*/\1/p' .github/workflows/test.yml | head -1)"
if [ -z "$IMAGE" ]; then
  # Until the workflow carries it, derive the tag from the installed Playwright version.
  IMAGE="mcr.microsoft.com/playwright:v$(node -p "require('@playwright/test/package.json').version")-noble"
fi

MODE=update
[ "${1:-}" = "--check" ] && MODE=check
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

# Inside a distrobox the container engine runs on the host, where the checkout is not under /run/host.
SRC="${PWD#/run/host}"

docker run --rm --ipc=host \
  -v "$SRC:/src:ro" -v "$OUT:/out" \
  "$IMAGE" bash -c '
    set -euo pipefail
    mkdir /work
    cd /src && tar --exclude=./node_modules --exclude=./dist --exclude=./.git --exclude=./server/node_modules -cf - . | tar -xf - -C /work
    cd /work
    npm ci --ignore-scripts
    if [ "$0" = check ]; then npm run test:e2e:visual; exit 0; fi
    npm run test:e2e:update
    cp -r e2e/__screenshots__/. /out/
  ' "$MODE"

[ "$MODE" = check ] && exit 0

rm -rf e2e/__screenshots__
mkdir -p e2e/__screenshots__
cp -r "$OUT"/. e2e/__screenshots__/
echo "Baselines written to e2e/__screenshots__:"
ls e2e/__screenshots__
