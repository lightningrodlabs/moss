#!/usr/bin/env bash
# Puts the macOS signing certificate in a keychain of its own for one build,
# and removes that keychain afterwards. A build machine that is used again
# keeps no certificate, and its login keychain is not changed.
#
#   macos-signing-keychain.sh create   reads P12_BASE64 and P12_PASSWORD
#   macos-signing-keychain.sh delete
#
# `create` exports CSC_KEYCHAIN to later steps, which is where electron-builder
# looks for the signing identity.
set -euo pipefail

: "${RUNNER_TEMP:?RUNNER_TEMP is not set}"
KEYCHAIN="$RUNNER_TEMP/moss-signing.keychain-db"
SAVED_LIST="$RUNNER_TEMP/moss-keychains-before.txt"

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
    if [ -n "${GITHUB_ENV:-}" ]; then
      echo "CSC_KEYCHAIN=$KEYCHAIN" >>"$GITHUB_ENV"
    fi
    ;;
  delete)
    if [ -f "$SAVED_LIST" ]; then
      set_search_list
      rm -f "$SAVED_LIST"
    fi
    security delete-keychain "$KEYCHAIN" 2>/dev/null || true
    rm -f "$RUNNER_TEMP/moss-signing.p12"
    ;;
  *)
    echo "usage: $0 create|delete" >&2
    exit 2
    ;;
esac
