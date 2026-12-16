#!/usr/bin/env bash
# Pre-push gate: license, keys, hygiene. Run from the repo root: bash scripts/prepush-check.sh
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0

# 1. .env must be ignored (and never tracked)
if ! git check-ignore -q .env; then echo "FAIL: .env is not git-ignored"; fail=1; fi
if git ls-files --error-unmatch .env >/dev/null 2>&1; then echo "FAIL: .env is tracked"; fail=1; fi

# 2. No data files tracked or staged (GRID license)
hits=$(git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter' || true)
if [ -n "$hits" ]; then echo "FAIL: banned data paths tracked:"; echo "$hits"; fail=1; fi

# 3. No key material anywhere in history (patterns only, never the keys)
revs=$(git rev-list --all)
if [ -n "$revs" ]; then
  keyhits=$(git grep -I -l -E 'perm-[A-Za-z0-9+/=]{20,}|sk_[a-f0-9]{40,}|fw_[A-Za-z0-9]{20,}' $revs -- 2>/dev/null | head -5 || true)
  if [ -n "$keyhits" ]; then echo "FAIL: key-like material found in history"; echo "$keyhits" | sed 's/:.*/ (path suppressed)/'; fail=1; fi
fi

# 4. No em dashes in authored text (LICENSE and the owner brief are exempt)
emhits=$(git grep -l -P '\x{2014}' -- ':!LICENSE' ':!idea.md' 2>/dev/null || true)
if [ -n "$emhits" ]; then echo "WARN: em dashes found in:"; echo "$emhits"; fi

if [ "$fail" -eq 0 ]; then echo "prepush-check: OK"; fi
exit $fail