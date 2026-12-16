#!/usr/bin/env bash
# Fails if any package export leaves code behind when imported but unused.
# With "sideEffects": false and side-effect-free module scope, each bundle must be empty.
set -euo pipefail
cd "$(dirname "$0")/../pkgs"

ESBUILD="${ESBUILD:-pnpm dlx -s esbuild@0.25}"
fail=0

for pkg in core @*; do
  json="$pkg/package.json"
  jq -e '.sideEffects == false' "$json" >/dev/null || { echo "FAIL $pkg: sideEffects is not false"; fail=1; }

  while IFS=$'\t' read -r subpath file; do
    out=$(cd "$pkg" && echo "import \"./$file\";" | $ESBUILD --bundle --format=esm \
      --platform=neutral --packages=external --external:'node:*' --log-level=error \
      --loader=ts --sourcefile=entry.ts 2>&1) || { echo "FAIL $pkg $subpath: $out"; fail=1; continue; }
    code=$(echo "$out" | grep -vE '^\s*$|^//|^Done in ' || true)
    if [[ -n "$code" ]]; then
      echo "FAIL $pkg $subpath retains $(echo "$code" | wc -c) bytes:"
      echo "$code" | head -5
      fail=1
    fi
  done < <(jq -r '.exports | to_entries[] | [.key, (.value | if type == "string" then . else (.import // .default // .types) end)] | @tsv' "$json")
done

[[ $fail == 0 ]] && echo "ok: all exports tree-shake to empty"
exit $fail
