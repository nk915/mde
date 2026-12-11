#!/bin/sh
# macOS Finder double-click launcher for MarkDown Studio Single-File Builder
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
sh "$SCRIPT_DIR/build-single.sh" "$@"

printf '창을 닫으려면 Enter 키를 누르세요...'
read -r _dummy || true
