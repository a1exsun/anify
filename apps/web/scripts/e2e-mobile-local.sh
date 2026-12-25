#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -x "./node_modules/.bin/playwright" ]]; then
  echo "Playwright is not installed. Run: pnpm install" >&2
  exit 1
fi

while [[ "${1:-}" == "--" ]]; do
  shift
done

exec ./node_modules/.bin/playwright test e2e/mobile-layout.spec.ts --project=iphone --project=pixel "$@"
