#!/bin/bash
# Публикует последний собранный .exe на сервере под стабильным именем

set -e
cd "$(dirname "$0")"

# Находим последний установщик в release/
EXE=$(ls -t release/*Setup*.exe 2>/dev/null | head -1)

if [ -z "$EXE" ]; then
  echo "❌ Установщик не найден в release/ — сначала выполните npm run electron:build:win"
  exit 1
fi

echo "📦 Копируем: $EXE"

mkdir -p dist/downloads
cp "$EXE" dist/downloads/a22-messenger-setup.exe

SIZE=$(du -h dist/downloads/a22-messenger-setup.exe | cut -f1)
echo "✅ Готово: dist/downloads/a22-messenger-setup.exe ($SIZE)"
echo ""
echo "🔗 Скачивание по ссылке:"
echo "   https://chat.a22mail.ru/downloads/a22-messenger-setup.exe"
