#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/antigravity/rassam_vector/android"
WEB_DIR="/home/antigravity/rassam_vector/web"
BUILD_DIR="$APP_DIR/build"
OUT_APK="/home/antigravity/RassamVector.apk"

SDK="/opt/android-sdk"
BUILD_TOOLS="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"

AAPT2="$BUILD_TOOLS/aapt2"
D8="$BUILD_TOOLS/d8"
ZIPALIGN="$BUILD_TOOLS/zipalign"
APKSIGNER="$BUILD_TOOLS/apksigner"

echo "[1/7] Preparing assets & build folders..."
rm -rf "$BUILD_DIR" "$APP_DIR/assets/www"
mkdir -p "$BUILD_DIR/compiled" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$APP_DIR/assets/www"
cp -r "$WEB_DIR/"* "$APP_DIR/assets/www/"

echo "[2/7] Compiling Android resources (aapt2)..."
"$AAPT2" compile --dir "$APP_DIR/res" -o "$BUILD_DIR/compiled_res.zip"

echo "[3/7] Linking resources & generating R.java..."
"$AAPT2" link \
  -o "$BUILD_DIR/unsigned.apk" \
  -I "$PLATFORM" \
  --manifest "$APP_DIR/AndroidManifest.xml" \
  --java "$BUILD_DIR/gen" \
  -A "$APP_DIR/assets" \
  --auto-add-overlay \
  "$BUILD_DIR/compiled_res.zip"

echo "[4/7] Compiling Java sources..."
javac -encoding UTF-8 -source 11 -target 11 \
  -cp "$PLATFORM" \
  -d "$BUILD_DIR/classes" \
  $(find "$APP_DIR/src" "$BUILD_DIR/gen" -name "*.java")

echo "[5/7] Converting bytecode to DEX (d8)..."
"$D8" --min-api 24 \
  --lib "$PLATFORM" \
  --output "$BUILD_DIR/dex" \
  $(find "$BUILD_DIR/classes" -name "*.class")

echo "[6/7] Packaging classes.dex & aligning APK..."
(cd "$BUILD_DIR/dex" && zip -q "$BUILD_DIR/unsigned.apk" classes.dex)
"$ZIPALIGN" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

echo "[7/7] Signing APK with release keystore..."
KEYSTORE="$APP_DIR/rassam.keystore"
KEY_ALIAS="${KEY_ALIAS:-rassamkey}"
KS_PASS="${KEYSTORE_PASS:-changeit}"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -dname "CN=Rassam Vector, OU=Studio, O=Rassam, L=Riyadh, C=SA" >/dev/null 2>&1
fi

"$APKSIGNER" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KS_PASS" \
  --key-pass "pass:$KS_PASS" \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

echo "Verifying APK signature..."
"$APKSIGNER" verify --print-certs "$OUT_APK"
ls -lh "$OUT_APK"
echo "SUCCESS: $OUT_APK"
