#!/usr/bin/env sh
set -eu

node /app/scripts/bootstrap-codex-plugin.mjs
exec node /app/dist/server/main.js
