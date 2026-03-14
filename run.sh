#!/bin/sh
cd "$(dirname "$0")"
PORT=8080
echo ""
echo "  Pyramid — http://localhost:$PORT"
echo "  Остановка: Ctrl+C"
echo ""
if command -v python3 >/dev/null 2>&1; then
  python3 -m http.server $PORT
elif command -v python >/dev/null 2>&1; then
  python -m http.server $PORT
else
  npx --yes serve -l $PORT
fi
