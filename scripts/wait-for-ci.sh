#!/usr/bin/env bash
set -eu

round=${1:-1}
if [[ $# -gt 1 || ! "$round" =~ ^[123]$ ]]; then
  printf 'Usage: bash scripts/wait-for-ci.sh [1|2|3]\n' >&2
  exit 2
fi

if ! command -v gh >/dev/null; then
  printf 'Install GitHub CLI and authenticate with gh auth login.\n' >&2
  exit 2
fi

commit=$(git rev-parse HEAD) || exit 2
branch=$(git symbolic-ref --quiet --short HEAD) || {
  printf 'Check out the branch whose push run you want to watch.\n' >&2
  exit 2
}

printf 'Waiting for CI round %s/3 for %s on %s.\n' "$round" "$commit" "$branch"
run_id=
for ((attempt = 1; attempt <= 12; attempt++)); do
  run_id=$(gh run list --workflow ci.yml --branch "$branch" --event push \
    --commit "$commit" --limit 1 --json databaseId --jq '.[0].databaseId // empty') || exit 2
  [[ -n "$run_id" ]] && break
  if ((attempt < 12)); then sleep 10; fi
done
if [[ -z "$run_id" ]]; then
  printf 'No matching push run appeared for %s on %s.\n' "$commit" "$branch" >&2
  exit 2
fi

gh run watch "$run_id" --compact || exit 2
conclusion=$(gh run view "$run_id" --json conclusion --jq .conclusion) || exit 2
url=$(gh run view "$run_id" --json url --jq .url) || exit 2
printf 'CI round %s/3 finished with %s. %s\n' "$round" "$conclusion" "$url"
if [[ "$conclusion" == success ]]; then exit 0; fi

if ! gh run view "$run_id" --log-failed; then
  printf 'Failed job logs are unavailable through gh. Open %s for details.\n' "$url" >&2
fi
if [[ "$round" == 3 ]]; then
  printf 'CI failed on round 3. Stop automatic fixes and pushes, and report the blocker.\n' >&2
  exit 3
fi
exit 1
