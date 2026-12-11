#!/bin/sh
# ==============================================================================
# MarkDown Studio - Single-File Portable HTML Builder (macOS / Linux / POSIX sh)
# Usage: sh build-single.sh  (or chmod +x build-single.sh && ./build-single.sh)
# Zero dependencies: uses only built-in POSIX sh, sed, grep, awk, wc (macOS BSD safe)
# ==============================================================================

set -eu

INPUT_FILE="${1:-index.html}"
OUTPUT_FILE="${2:-MarkDown-Studio.html}"

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

case "$INPUT_FILE" in
  /*) INPUT_PATH="$INPUT_FILE" ;;
  *)  INPUT_PATH="$ROOT_DIR/$INPUT_FILE" ;;
esac

case "$OUTPUT_FILE" in
  /*) OUTPUT_PATH="$OUTPUT_FILE" ;;
  *)  OUTPUT_PATH="$ROOT_DIR/$OUTPUT_FILE" ;;
esac

if [ ! -f "$INPUT_PATH" ]; then
  printf '[오류] 입력 파일을 찾을 수 없습니다: %s\n' "$INPUT_PATH" >&2
  exit 1
fi

BODY_TMP="${OUTPUT_PATH}.body.$$"
OUT_TMP="${OUTPUT_PATH}.out.$$"
trap 'rm -f "$BODY_TMP" "$OUT_TMP"' EXIT INT TERM

CR="$(printf '\r')"
BOM="$(printf '\357\273\277')"
CSS_COUNT=0
JS_COUNT=0
BUNDLED_CSS=""
BUNDLED_JS=""
DOCTYPE_LINE=""
HAS_DOCTYPE=0
LINE_NUM=0

extract_attr() {
  _tag="$1"
  _attr_pattern="$2"
  _val="$(printf '%s\n' "$_tag" | LC_ALL=C sed -n "s/.*[[:space:]]${_attr_pattern}[[:space:]]*=[[:space:]]*\"\([^\"]*\)\".*/\1/p")"
  if [ -z "$_val" ]; then
    _val="$(printf '%s\n' "$_tag" | LC_ALL=C sed -n "s/.*[[:space:]]${_attr_pattern}[[:space:]]*=[[:space:]]*'\([^']*\)'.*/\1/p")"
  fi
  printf '%s' "$_val"
}

is_external_url() {
  case "$1" in
    http://*|https://*|HTTP://*|HTTPS://*|//*|data:*|DATA:*)
      return 0 ;;
    *)
      return 1 ;;
  esac
}

: > "$BODY_TMP"

while IFS= read -r raw_line || [ -n "$raw_line" ]; do
  LINE_NUM=$((LINE_NUM + 1))
  line="${raw_line%"$CR"}"

  if [ "$LINE_NUM" -eq 1 ]; then
    line="${line#"$BOM"}"
    if printf '%s\n' "$line" | LC_ALL=C grep -qi '^[[:space:]]*<!DOCTYPE[[:space:]]\{1,\}html>'; then
      DOCTYPE_LINE="$line"
      HAS_DOCTYPE=1
      continue
    fi
  fi

  # 1. Inline local <link rel="stylesheet" href="...">
  case "$line" in
    *"<"[Ll][Ii][Nn][Kk]*)
      if printf '%s\n' "$line" | LC_ALL=C grep -qi '<link[[:space:]]' && \
         printf '%s\n' "$line" | LC_ALL=C grep -qi '[[:space:]]rel[[:space:]]*=[[:space:]]*["'\'']stylesheet["'\'']'; then
        REL_PATH="$(extract_attr "$line" '[hH][rR][eE][fF]')"
        if [ -n "$REL_PATH" ] && ! is_external_url "$REL_PATH"; then
          FULL_PATH="$ROOT_DIR/$REL_PATH"
          if [ ! -f "$FULL_PATH" ]; then
            printf '[오류] CSS 파일을 찾을 수 없습니다: %s (%s)\n' "$REL_PATH" "$FULL_PATH" >&2
            exit 1
          fi
          {
            printf '  <style>\n'
            printf '/* === Bundled: %s === */\n' "$REL_PATH"
            LC_ALL=C sed 's|<\(/[sS][tT][yY][lL][eE]\)|<\\\1|g' "$FULL_PATH"
            printf '\n  </style>\n'
          } >> "$BODY_TMP"
          CSS_COUNT=$((CSS_COUNT + 1))
          if [ -n "$BUNDLED_CSS" ]; then
            BUNDLED_CSS="$BUNDLED_CSS, $REL_PATH"
          else
            BUNDLED_CSS="$REL_PATH"
          fi
          continue
        fi
      fi
      ;;
  esac

  # 2. Inline local <script src="..."></script>
  case "$line" in
    *"<"[Ss][Cc][Rr][Ii][Pp][Tt]*)
      if printf '%s\n' "$line" | LC_ALL=C grep -qi '<script[[:space:]]' && \
         printf '%s\n' "$line" | LC_ALL=C grep -qi '[[:space:]]src[[:space:]]*=' && \
         printf '%s\n' "$line" | LC_ALL=C grep -qi '</script>'; then
        REL_PATH="$(extract_attr "$line" '[sS][rR][cC]')"
        if [ -n "$REL_PATH" ] && ! is_external_url "$REL_PATH"; then
          FULL_PATH="$ROOT_DIR/$REL_PATH"
          if [ ! -f "$FULL_PATH" ]; then
            printf '[오류] JS 파일을 찾을 수 없습니다: %s (%s)\n' "$REL_PATH" "$FULL_PATH" >&2
            exit 1
          fi
          {
            printf '  <script>\n'
            printf '/* === Bundled: %s === */\n' "$REL_PATH"
            LC_ALL=C sed 's|<\(/[sS][cC][rR][iI][pP][tT]\)|<\\\1|g' "$FULL_PATH"
            printf '\n  </script>\n'
          } >> "$BODY_TMP"
          JS_COUNT=$((JS_COUNT + 1))
          if [ -n "$BUNDLED_JS" ]; then
            BUNDLED_JS="$BUNDLED_JS, $REL_PATH"
          else
            BUNDLED_JS="$REL_PATH"
          fi
          continue
        fi
      fi
      ;;
  esac

  printf '%s\n' "$line" >> "$BODY_TMP"
done < "$INPUT_PATH"

TIMESTAMP="$(date '+%Y-%m-%d %H:%M:%S')"
BANNER="<!-- MarkDown Studio Single-File Portable Edition | Built: $TIMESTAMP | CSS: $CSS_COUNT, JS: $JS_COUNT -->"

{
  if [ "$HAS_DOCTYPE" -eq 1 ]; then
    printf '%s\n' "$DOCTYPE_LINE"
  fi
  printf '%s\n' "$BANNER"
  cat "$BODY_TMP"
} > "$OUT_TMP"

mv -f "$OUT_TMP" "$OUTPUT_PATH"
rm -f "$BODY_TMP"

BYTES="$(wc -c < "$OUTPUT_PATH" | tr -d '[:space:]')"
SIZE_KB="$(awk -v b="$BYTES" 'BEGIN { printf "%.1f", b / 1024 }')"

printf '\n'
printf '[OK] 단일 배포 파일 생성 완료!\n'
printf '  출력 파일 : %s (%s KB)\n' "$OUTPUT_PATH" "$SIZE_KB"
printf '  포함 CSS  : %s\n' "$BUNDLED_CSS"
printf '  포함 JS   : %s\n' "$BUNDLED_JS"
printf '\n'
