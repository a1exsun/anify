#!/usr/bin/env sh
set -eu

node /app/scripts/bootstrap-codex-plugin.ts
exec node /app/dist/server/main.js
