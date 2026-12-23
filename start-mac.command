#!/bin/bash
set -e
cd -- "$(dirname -- "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v npm >/dev/null 2>&1; then
  echo 'Установите Node.js с https://nodejs.org/en/download и запустите файл снова.'
  read -r -p 'Нажмите Enter, чтобы закрыть окно.'
  exit 1
fi
if [ ! -d node_modules ]; then npm ci; fi
npm run build
npm start -- --open
