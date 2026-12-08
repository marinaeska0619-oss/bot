#!/usr/bin/env bash
# Помощник Учи.ру — лаунчер для Linux и macOS
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Node.js не найден."
  echo "  Ubuntu/Debian:  sudo apt install nodejs"
  echo "  macOS:          brew install node"
  echo "  или скачайте с https://nodejs.org/ru"
  echo
  read -r -p "  Нажмите Enter, чтобы закрыть..." _
  exit 1
fi

if [ -f build.js ] && [ -d src ]; then
  node build.js >/dev/null 2>&1 || true
fi

exec node app/server.js
