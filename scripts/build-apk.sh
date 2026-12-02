#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}
if [[ -z "$sdk" ]]; then
  echo "Set ANDROID_SDK_ROOT to your Android SDK directory." >&2
  exit 1
fi
tools="$sdk/build-tools/35.0.0"
android="$sdk/platforms/android-35/android.jar"
work="$PWD/build"
dist="$PWD/dist"
mkdir -p "$work/classes" "$work/dex" "$dist"

"$tools/aapt2" compile --dir app/src/main/res -o "$work/resources.zip"
"$tools/aapt2" link -o "$work/package.apk" -I "$android" --manifest app/src/main/AndroidManifest.xml \
  -A app/src/main/assets "$work/resources.zip"
javac --release 8 -classpath "$android" -d "$work/classes" app/src/main/java/com/venomhomesolutions/tracker/*.java
jar cf "$work/classes.jar" -C "$work/classes" .
"$tools/d8" --lib "$android" --min-api 26 --output "$work/dex" "$work/classes.jar"
(cd "$work/dex" && zip -q "$work/package.apk" classes.dex)
"$tools/zipalign" -f 4 "$work/package.apk" "$work/aligned.apk"

if [[ -n "${VENOM_KEYSTORE:-}" ]]; then
  "$tools/apksigner" sign --v4-signing-enabled false --ks "$VENOM_KEYSTORE" \
    --out "$dist/venom-workbench.apk" "$work/aligned.apk"
else
  keystore="$work/venom-debug.keystore"
  if [[ ! -f "$keystore" ]]; then
    keytool -genkeypair -keystore "$keystore" -storepass android -keypass android -alias androiddebugkey \
      -dname "CN=Venom Local Development" -keyalg RSA -keysize 2048 -validity 10000
  fi
  "$tools/apksigner" sign --v4-signing-enabled false --ks "$keystore" --ks-pass pass:android \
    --out "$dist/venom-workbench.apk" "$work/aligned.apk"
fi
"$tools/apksigner" verify --verbose "$dist/venom-workbench.apk"
