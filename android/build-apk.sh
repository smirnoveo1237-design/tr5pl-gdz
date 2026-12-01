#!/usr/bin/env bash
# Сборка APK без Gradle и Android Studio: aapt2 → javac → d8 → zipalign → apksigner.
#
# Нужны: JDK 17, Android build-tools 35 и platform android-35.
# По умолчанию ищутся в ../.toolchain (см. README → «APK»), путь можно задать переменными
# JAVA_HOME, BUILD_TOOLS_DIR, PLATFORM_DIR.
#
# Примеры:
#   ./build-apk.sh
#   GDZ_START_URL=https://мой-домен/ GDZ_APK_OUT=../gdz-ai.apk ./build-apk.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
TOOLCHAIN="${GDZ_TOOLCHAIN:-$ROOT/.toolchain}"

pick() {
  local found
  found="$(ls -d "$@" 2>/dev/null | head -1 || true)"
  printf '%s' "$found"
}

JDK="${JAVA_HOME:-$(pick "$TOOLCHAIN"/jdk*/ "$TOOLCHAIN"/jdk-*/)}"
JDK="${JDK%/}"
BT="${BUILD_TOOLS_DIR:-$(pick "$TOOLCHAIN"/android/build-tools/*/)}"
BT="${BT%/}"
PLATFORM="${PLATFORM_DIR:-$(pick "$TOOLCHAIN"/android/platforms/android-*/)}"
PLATFORM="${PLATFORM%/}"

START_URL="${GDZ_START_URL:-https://tr5pl-gdz.onrender.com/}"
VERSION_CODE=3
VERSION_NAME="1.2.0"
OUT="${GDZ_APK_OUT:-$ROOT/tr5pl-gdz-$VERSION_NAME.apk}"
BUILD="$HERE/build-manual"

die() { echo "Ошибка: $*" >&2; exit 1; }

[ -x "$JDK/bin/javac" ] || die "не найден JDK 17 (JAVA_HOME=$JDK). Скачайте Temurin 17."
[ -x "$BT/aapt2.exe" ] || [ -x "$BT/aapt2" ] || die "не найден aapt2 в BUILD_TOOLS_DIR=$BT"
[ -f "$PLATFORM/android.jar" ] || die "не найден android.jar (PLATFORM_DIR=$PLATFORM)"
command -v python >/dev/null || die "нужен python3 для упаковки classes.dex"

export PATH="$JDK/bin:$PATH"
AAPT2="$BT/aapt2"; ZIPALIGN="$BT/zipalign"; APKSIGNER="$BT/apksigner"
[ -x "$AAPT2" ] || AAPT2="$BT/aapt2.exe"
[ -x "$ZIPALIGN" ] || ZIPALIGN="$BT/zipalign.exe"
[ -x "$APKSIGNER" ] || APKSIGNER="$BT/apksigner.bat"
[ -f "$BT/d8.bat" ] && D8="$BT/d8.bat" || D8="$BT/d8"
command -v java >/dev/null || die "java не в PATH"

echo "→ JDK: $JDK"
echo "→ build-tools: $BT"
echo "→ platform: $PLATFORM"
echo "→ START_URL: $START_URL"

rm -rf "$BUILD"
mkdir -p "$BUILD/gen/ru/gdzai/app" "$BUILD/classes"

echo "[1/6] resources (aapt2 compile + link)"
# Gradle подставляет package из namespace, а aapt2 напрямую требует его в манифесте.
sed 's|<manifest |<manifest package="ru.gdzai.app" |' \
  "$HERE/app/src/main/AndroidManifest.xml" > "$BUILD/AndroidManifest.xml"
"$AAPT2" compile --dir "$HERE/app/src/main/res" -o "$BUILD/res.zip"
"$AAPT2" link \
  -o "$BUILD/app-unsigned.apk" \
  -I "$PLATFORM/android.jar" \
  --manifest "$BUILD/AndroidManifest.xml" \
  -R "$BUILD/res.zip" \
  --java "$BUILD/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 35 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay

cat > "$BUILD/gen/ru/gdzai/app/BuildConfig.java" <<EOF
package ru.gdzai.app;

public final class BuildConfig {
    public static final boolean DEBUG = false;
    public static final String APPLICATION_ID = "ru.gdzai.app";
    public static final int VERSION_CODE = $VERSION_CODE;
    public static final String VERSION_NAME = "$VERSION_NAME";
    public static final String START_URL = "$START_URL";
}
EOF

echo "[2/6] javac"
# javac/d8 читают списки файлов из @file и не получают msys-конвертацию путей —
# поэтому пути внутри списков сразу пишем в Windows-виде.
to_win() {
  if [ -d "$1" ]; then (cd "$1" && pwd -W); else printf '%s/%s' "$(cd "$(dirname "$1")" && pwd -W)" "$(basename "$1")"; fi
}
find "$HERE/app/src/main/java" "$BUILD/gen" -name '*.java' -print0 \
  | while IFS= read -r -d '' f; do to_win "$f"; echo; done > "$BUILD/sources.txt"
[ -s "$BUILD/sources.txt" ] || die "не найдены исходники Java"
# -g:none: без отладочной информации — dex меньше и компилируется быстрее.
"$JDK/bin/javac" -encoding UTF-8 -source 17 -target 17 -nowarn -g:none \
  -classpath "$PLATFORM/android.jar" -d "$BUILD/classes" @"$BUILD/sources.txt" 2>&1 | grep -v 'bootstrap class path' || true
[ -f "$BUILD/classes/ru/gdzai/app/MainActivity.class" ] || die "javac не собрал MainActivity"

echo "[3/6] d8 (dex)"
find "$BUILD/classes" -name '*.class' -print0 \
  | while IFS= read -r -d '' f; do to_win "$f"; echo; done > "$BUILD/classes.txt"
"$D8" --release --lib "$PLATFORM/android.jar" --min-api 24 --output "$BUILD" @"$BUILD/classes.txt"
[ -f "$BUILD/classes.dex" ] || die "d8 не создал classes.dex"

echo "[4/6] упаковка classes.dex"
python - "$BUILD/app-unsigned.apk" "$BUILD/classes.dex" <<'PY'
import sys, zipfile
apk, dex = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
PY

echo "[5/6] zipalign (-p: страничное выравнивание, быстрее mmap)"
"$ZIPALIGN" -p -f 4 "$BUILD/app-unsigned.apk" "$BUILD/app-aligned.apk"

echo "[6/6] подпись (debug keystore)"
KS="$HERE/debug.keystore"
if [ ! -f "$KS" ]; then
  "$JDK/bin/keytool" -genkeypair -v -keystore "$KS" -storepass android -keypass android \
    -alias gdzai -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=GDZ AI, OU=Mobile, O=GDZ AI, L=Moscow, C=RU" >/dev/null
fi
"$APKSIGNER" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias gdzai --out "$OUT" "$BUILD/app-aligned.apk"
"$APKSIGNER" verify --print-certs "$OUT" | head -3

echo
echo "Готово: $OUT ($(du -h "$OUT" | cut -f1))"
