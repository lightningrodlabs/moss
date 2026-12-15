#!/usr/bin/env bash
# Puts the macOS signing certificate in a keychain of its own and the
# notarization key in a file, for one build, and removes both afterwards. A
# build machine that is used again keeps no certificate and no key, and its
# login keychain is not changed.
#
#   macos-signing-keychain.sh create   reads P12_BASE64, P12_PASSWORD,
#                                      API_ISSUER, API_KEY_ID and API_KEY_P8
#   macos-signing-keychain.sh delete
#
# `create` exports CSC_KEYCHAIN to later steps, which is where electron-builder
# looks for the signing identity. It also exports APPLE_API_ISSUER,
# APPLE_API_KEY_ID and APPLE_API_KEY_PATH, which scripts/notarize.js reads: the
# team's App Store Connect API key, so notarization needs no person's Apple ID.
set -euo pipefail

: "${RUNNER_TEMP:?RUNNER_TEMP is not set}"
KEYCHAIN="$RUNNER_TEMP/moss-signing.keychain-db"
SAVED_LIST="$RUNNER_TEMP/moss-keychains-before.txt"
API_KEY_FILE="$RUNNER_TEMP/moss-notarization-key.p8"

# The user's keychain search list, one path per line.
search_list() {
  security list-keychains -d user | sed -e 's/^[[:space:]]*"//' -e 's/"[[:space:]]*$//'
}

# Sets the search list to the given keychain, if any, followed by the saved list.
set_search_list() {
  local list=("$@")
  while IFS= read -r path; do
    [ -n "$path" ] && list+=("$path")
  done <"$SAVED_LIST"
  # The macOS bash is 3.2, which rejects an empty array under `set -u`.
  security list-keychains -d user -s ${list[@]+"${list[@]}"}
}

case "${1:-}" in
  create)
    : "${P12_BASE64:?P12_BASE64 is not set}"
    : "${P12_PASSWORD:?P12_PASSWORD is not set}"
    : "${API_ISSUER:?the secret APPLE_API_ISSUER is not available}"
    : "${API_KEY_ID:?the secret APPLE_API_KEY_ID is not available}"
    : "${API_KEY_P8:?the secret APPLE_API_KEY_P8 is not available}"
    password="$(openssl rand -hex 24)"
    certificate="$RUNNER_TEMP/moss-signing.p12"

    security delete-keychain "$KEYCHAIN" 2>/dev/null || true
    search_list | grep -vF "$KEYCHAIN" >"$SAVED_LIST" || true

    security create-keychain -p "$password" "$KEYCHAIN"
    # No lock on sleep, and no lock before a long build and notarization end.
    security set-keychain-settings -t 21600 "$KEYCHAIN"
    security unlock-keychain -p "$password" "$KEYCHAIN"

    printf '%s' "$P12_BASE64" | base64 --decode >"$certificate"
    security import "$certificate" -k "$KEYCHAIN" -P "$P12_PASSWORD" \
      -T /usr/bin/codesign -T /usr/bin/productbuild
    rm -f "$certificate"

    # Lets codesign use the key with no dialog.
    security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$KEYCHAIN" >/dev/null
    set_search_list "$KEYCHAIN"

    echo "Signing identities in the build keychain:"
    security find-identity -v -p codesigning "$KEYCHAIN"

    rm -f "$API_KEY_FILE"
    (umask 077 && printf '%s\n' "$API_KEY_P8" >"$API_KEY_FILE")

    if [ -n "${GITHUB_ENV:-}" ]; then
      {
        echo "CSC_KEYCHAIN=$KEYCHAIN"
        echo "APPLE_API_ISSUER=$API_ISSUER"
        echo "APPLE_API_KEY_ID=$API_KEY_ID"
        echo "APPLE_API_KEY_PATH=$API_KEY_FILE"
      } >>"$GITHUB_ENV"
    fi
    ;;
  delete)
    rm -f "$API_KEY_FILE" "$RUNNER_TEMP/moss-signing.p12"
    if [ -f "$SAVED_LIST" ]; then
      set_search_list
      rm -f "$SAVED_LIST"
    fi
    security delete-keychain "$KEYCHAIN" 2>/dev/null || true
    ;;
  *)
    echo "usage: $0 create|delete" >&2
    exit 2
    ;;
esac
