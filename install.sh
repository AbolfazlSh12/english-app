#!/usr/bin/env bash
set -euo pipefail

SRC_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}" 2>/dev/null || echo "${BASH_SOURCE[0]}")")" && pwd)"
OS_TYPE="$(uname -s)"

echo "=================================================="
echo "   🚀 نصب خودکار نرم‌افزار AirEnglish"
echo "=================================================="

# 1. Check Python 3
if ! command -v python3 >/dev/null 2>&1; then
  echo "⏳ پایتون ۳ روی سیستم پیدا نشد. در حال تلاش برای نصب خودکار..."
  if command -v apt-get >/dev/null 2>&1; then
    sudo apt-get update && sudo apt-get install -y python3
  elif command -v dnf >/dev/null 2>&1; then
    sudo dnf install -y python3
  elif command -v pacman >/dev/null 2>&1; then
    sudo pacman -Sy --noconfirm python
  elif command -v brew >/dev/null 2>&1; then
    brew install python
  else
    echo "❌ لطفاً ابتدا Python 3 را نصب کنید و دوباره install.sh را اجرا نمایید."
    exit 1
  fi
fi

# 2. Build frontend only if pre-built dist/ is missing
if [[ ! -f "${SRC_DIR}/frontend/dist/index.html" ]]; then
  if command -v npm >/dev/null 2>&1; then
    echo "📦 در حال آماده‌سازی رابط گرافیکی..."
    (cd "${SRC_DIR}/frontend" && npm install && npm run build)
  else
    echo "❌ پوشه frontend/dist یافت نشد و npm نصب نیست."
    exit 1
  fi
fi

# 3. Determine target installation directory (safe outside Downloads!)
if [[ "${1:-}" == "--in-place" ]]; then
  INSTALL_DIR="${SRC_DIR}"
elif [[ "${OS_TYPE}" == "Darwin" ]]; then
  INSTALL_DIR="${HOME}/Library/Application Support/AirEnglish"
else
  INSTALL_DIR="${HOME}/.local/share/AirEnglish"
fi

if [[ "${SRC_DIR}" != "${INSTALL_DIR}" ]]; then
  echo "📂 در حال کپی فایل‌های برنامه در مسیر امن: ${INSTALL_DIR}"
  mkdir -p "${INSTALL_DIR}/frontend"
  rm -rf "${INSTALL_DIR}/backend" "${INSTALL_DIR}/assets" "${INSTALL_DIR}/frontend/dist"
  cp -r "${SRC_DIR}/backend" "${INSTALL_DIR}/backend"
  cp -r "${SRC_DIR}/assets" "${INSTALL_DIR}/assets"
  cp -r "${SRC_DIR}/frontend/dist" "${INSTALL_DIR}/frontend/dist"
  cp "${SRC_DIR}/run.py" "${INSTALL_DIR}/run.py"
  [[ -f "${SRC_DIR}/launch.sh" ]] && cp "${SRC_DIR}/launch.sh" "${INSTALL_DIR}/launch.sh"
  [[ -f "${SRC_DIR}/README.md" ]] && cp "${SRC_DIR}/README.md" "${INSTALL_DIR}/README.md"
  # Note: ${INSTALL_DIR}/data is intentionally preserved so user progress is never overwritten!
fi

chmod +x "${INSTALL_DIR}/run.py" "${INSTALL_DIR}/backend/server.py"
[[ -f "${INSTALL_DIR}/launch.sh" ]] && chmod +x "${INSTALL_DIR}/launch.sh"

# 4. Create CLI shortcut in ~/.local/bin/airenglish
BIN_DIR="${HOME}/.local/bin"
mkdir -p "${BIN_DIR}"
cat > "${BIN_DIR}/airenglish" <<EOF
#!/usr/bin/env bash
exec python3 "${INSTALL_DIR}/run.py" "\$@"
EOF
chmod +x "${BIN_DIR}/airenglish"

for rc in "${HOME}/.bashrc" "${HOME}/.zshrc"; do
  if [[ -f "${rc}" ]] && ! grep -q '.local/bin' "${rc}"; then
    echo 'export PATH="$HOME/.local/bin:$PATH"' >> "${rc}"
  fi
done

# 5. Create OS-specific Desktop / Application Menu Shortcut
if [[ "${OS_TYPE}" == "Darwin" ]]; then
  APP_BUNDLE="${HOME}/Applications/AirEnglish.app/Contents/MacOS"
  mkdir -p "${APP_BUNDLE}"
  cat > "${APP_BUNDLE}/AirEnglish" <<EOF
#!/usr/bin/env bash
exec python3 "${INSTALL_DIR}/run.py"
EOF
  chmod +x "${APP_BUNDLE}/AirEnglish"
  echo "✅ آیکون برنامه در ~/Applications/AirEnglish.app ساخته شد."
else
  DESKTOP_ENTRY_DIR="${HOME}/.local/share/applications"
  mkdir -p "${DESKTOP_ENTRY_DIR}"
  cat > "${DESKTOP_ENTRY_DIR}/air-english.desktop" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=AirEnglish
GenericName=Daily English Practice
Comment=تمرین روزانه زبان انگلیسی (فلش‌کارت هوشمند، شنیداری، تلفظ و ژورنال)
Exec=python3 "${INSTALL_DIR}/run.py"
Icon=${INSTALL_DIR}/assets/icon.png
Terminal=false
Categories=Education;Languages;
Keywords=English;Language;Flashcards;SRS;زبان;انگلیسی;لایتنر;
StartupWMClass=AirEnglish
EOF
  chmod +x "${DESKTOP_ENTRY_DIR}/air-english.desktop"
  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "${DESKTOP_ENTRY_DIR}" 2>/dev/null || true
  fi

  if [[ -d "${HOME}/Desktop" ]]; then
    cp "${DESKTOP_ENTRY_DIR}/air-english.desktop" "${HOME}/Desktop/AirEnglish.desktop"
    chmod +x "${HOME}/Desktop/AirEnglish.desktop"
    if command -v gio >/dev/null 2>&1; then
      gio set "${HOME}/Desktop/AirEnglish.desktop" metadata::trusted true 2>/dev/null || true
    fi
  fi
fi

echo ""
echo "✅ نصب با موفقیت کامل شد!"
echo "   • از منوی برنامه‌ها (یا دسکتاپ) روی آیکون AirEnglish کلیک کنید."
echo "   • یا در ترمینال بنویسید: airenglish"
echo ""
echo "🚀 در حال باز کردن AirEnglish..."
python3 "${INSTALL_DIR}/run.py" || true
