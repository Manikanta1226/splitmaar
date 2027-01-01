#!/usr/bin/env bash
# check-apk.sh FILE FINGERPRINT: is the APK signed with the key that the website names?
# Otherwise phones refuse the update, and invite links do not open in the app.
set -euo pipefail
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -1)
signed=$("$tools/apksigner" verify --print-certs "$1" | sed -n 's/.*certificate SHA-256 digest: //p' | head -1)
wanted=$(printf %s "$2" | tr -d ': \r\n' | tr '[:upper:]' '[:lower:]')
if [ "$signed" != "$wanted" ]; then
  echo "::error::The APK is signed with $signed, but VITE_ANDROID_CERT_SHA256 says $wanted."
  exit 1
fi
echo "Signed with the right key: $signed"
