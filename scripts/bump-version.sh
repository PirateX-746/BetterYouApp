#!/usr/bin/env bash
# Sets the release version for the whole app (frontend + backend stay in step).
#
#   scripts/bump-version.sh patch    # 1.1.0 -> 1.1.1  bug fixes only
#   scripts/bump-version.sh minor    # 1.1.0 -> 1.2.0  new feature
#   scripts/bump-version.sh major    # 1.1.0 -> 2.0.0  users or data must adapt
#   scripts/bump-version.sh 1.4.2    # an exact version
#
# Only edits package.json / package-lock.json; it never commits or tags.
# The tag and GitHub Release are made by .github/workflows/release.yml when
# the DEV -> main pull request is merged. See RELEASING.md.
set -euo pipefail

if [ $# -ne 1 ]; then
  sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
fi

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/frontend"
new="$(npm version "$1" --no-git-tag-version --allow-same-version | tr -d 'v')"
cd "$root/backend"
npm version "$new" --no-git-tag-version --allow-same-version >/dev/null

echo "Version is now $new (frontend + backend)."
echo "Next: commit on DEV, open the DEV -> main pull request, write the notes in its description."
