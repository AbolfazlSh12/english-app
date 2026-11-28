#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
DESKTOP_DIR="${HOME}/.local/share/applications"
BIN_DIR="${HOME}/.local/bin"

chmod +x "${APP_DIR}/launch.sh" "${APP_DIR}/backend/server.py"
mkdir -p "${DESKTOP_DIR}" "${BIN_DIR}"

ln -sf "${APP_DIR}/launch.sh" "${BIN_DIR}/airenglish"

cat > "${DESKTOP_DIR}/air-english.desktop" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=AirEnglish
GenericName=Daily English Practice
Comment=تمرین روزانه زبان انگلیسی (فلش‌کارت هوشمند، شنیداری، تلفظ و ژورنال)
Exec=${APP_DIR}/launch.sh
Icon=${APP_DIR}/assets/icon.svg
Terminal=false
Categories=Education;Languages;
Keywords=English;Language;Flashcards;SRS;زبان;انگلیسی;لایتنر;
StartupWMClass=AirEnglish
EOF

chmod +x "${DESKTOP_DIR}/air-english.desktop"
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${DESKTOP_DIR}" 2>/dev/null || true
fi

echo "AirEnglish desktop launcher installed successfully!"
echo "- Application Menu: search for 'AirEnglish'"
echo "- Terminal command: airenglish"
