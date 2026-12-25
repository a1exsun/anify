#!/usr/bin/env bash
# Serve the packaged UE 5.9 Web (Wasm + WebGPU) build over HTTPS on the local 192.168.x.x LAN.
# Browsers require HTTPS (Secure Context) on non-localhost IPs for WebGPU and SharedArrayBuffer (COOP/COEP).
#
# Usage:
#   ./Tools/serve_web_lan.sh                      # HTTPS on 0.0.0.0:8916 (auto-detects 192.168.x.x)
#   PORT=8443 ./Tools/serve_web_lan.sh            # Custom port
#   LAN_IP=192.0.2.10 ./Tools/serve_web_lan.sh     # Explicit LAN IP for TLS SAN
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EXPORT_DIR="${WEB_EXPORT_DIR:-$ROOT/Saved/WebExport}"
STAGE_DIR="$EXPORT_DIR/Wasm"
SERVE_PY="$EXPORT_DIR/serve.py"
PORT="${PORT:-8916}"
BIND="${BIND:-0.0.0.0}"

if [[ ! -d "$STAGE_DIR" || ! -f "$SERVE_PY" ]]; then
  echo "Error: Web export not found at $STAGE_DIR" >&2
  echo "Build and package the Wasm target first (see README.md)." >&2
  exit 1
fi

detect_lan_ip() {
  if [[ -n "${LAN_IP:-}" ]]; then
    echo "$LAN_IP"
    return
  fi
  local ip=""
  if command -v ifconfig >/dev/null 2>&1; then
    ip="$(ifconfig 2>/dev/null | awk '/inet 192\.168\./ {print $2; exit}')"
    if [[ -z "$ip" ]]; then
      ip="$(ifconfig 2>/dev/null | awk '/inet (10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/ {print $2; exit}')"
    fi
  elif command -v ip >/dev/null 2>&1; then
    ip="$(ip -4 addr show 2>/dev/null | awk '/inet 192\.168\./ {split($2,a,"/"); print a[1]; exit}')"
  fi
  echo "${ip:-127.0.0.1}"
}

pick_python() {
  for cand in python3 python; do
    if command -v "$cand" >/dev/null 2>&1 && "$cand" -c 'import sys; sys.exit(sys.version_info < (3, 8))' >/dev/null 2>&1; then
      command -v "$cand"
      return
    fi
  done
  echo "Error: Python 3.8+ is required." >&2
  exit 1
}

LAN_IP="$(detect_lan_ip)"
PY="$(pick_python)"
TLS_DIR="$EXPORT_DIR/.tls"
CERT="$TLS_DIR/lan.crt"
KEY="$TLS_DIR/lan.key"

mkdir -p "$TLS_DIR"

need_cert=0
if [[ ! -f "$CERT" || ! -f "$KEY" ]]; then
  need_cert=1
elif ! openssl x509 -in "$CERT" -noout -text 2>/dev/null | grep -q "IP Address:${LAN_IP}"; then
  need_cert=1
fi

if [[ "$need_cert" -eq 1 ]]; then
  echo "Generating self-signed HTTPS certificate for ${LAN_IP} (valid 30 days)..."
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
    -keyout "$KEY" -out "$CERT" \
    -subj "/CN=${LAN_IP}" \
    -addext "subjectAltName=IP:${LAN_IP},IP:127.0.0.1,DNS:localhost" >/dev/null 2>&1
fi

echo "Starting UE 5.9 Web (Wasm + WebGPU) LAN HTTPS server:"
echo "  LAN:   https://${LAN_IP}:${PORT}/index.html"
echo "  Local: https://localhost:${PORT}/index.html"
echo "  Note:  First visit on another LAN device requires accepting the self-signed HTTPS cert warning."
echo "  Stop:  Ctrl+C"
echo

exec "$PY" -I -B "$SERVE_PY" \
  --root "$STAGE_DIR" \
  --bind "$BIND" \
  --port "$PORT" \
  --tls-cert "$CERT" \
  --tls-key "$KEY" \
  "$@"
