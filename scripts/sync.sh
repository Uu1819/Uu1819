#!/usr/bin/env bash
# 从上游拉取最新规则文件到 rules/; 某个源失败时保留本地旧文件, 不中断其余同步。
set -u
cd "$(dirname "$0")/.."
mkdir -p rules
fail=0
while IFS=$'\t' read -r name url; do
  [ -z "$name" ] && continue
  tmp="$(mktemp)"
  if curl -fsSL --max-time 120 "$url" -o "$tmp" && [ -s "$tmp" ]; then
    if ! cmp -s "$tmp" "rules/$name" 2>/dev/null; then
      mv "$tmp" "rules/$name"
      echo "updated: $name"
    else
      rm -f "$tmp"
      echo "unchanged: $name"
    fi
  else
    rm -f "$tmp"
    echo "FAILED (kept local copy): $name <- $url" >&2
    fail=1
  fi
done < scripts/sources.tsv
exit $fail
