#!/bin/bash
# Копирует установщики в /www/wwwroot/chat.a22mail.ru/downloads/
# (не в dist/ — чтобы не попадали в cap sync android / backup)
set -e
cd "$(dirname "$0")/.."  # → корень проекта

mkdir -p downloads

[ -f web/android/app/build/outputs/apk/debug/app-debug.apk ] && \
  cp web/android/app/build/outputs/apk/debug/app-debug.apk downloads/a22-messenger-android.apk && \
  echo "✅ Android APK" || echo "⚠️  APK не найден"

WINSETUP=$(ls -t web/release/*Setup*.exe 2>/dev/null | head -1)
[ -n "$WINSETUP" ] && cp "$WINSETUP" downloads/a22-messenger-setup.exe && echo "✅ Windows EXE" || echo "⚠️  Windows не собран"

MACDMG=$(ls -t web/release/*.dmg 2>/dev/null | head -1)
[ -n "$MACDMG" ] && cp "$MACDMG" downloads/a22-messenger-macos.dmg && echo "✅ macOS DMG" || echo "⚠️  macOS не собран"

echo ""
ls -lh downloads/
