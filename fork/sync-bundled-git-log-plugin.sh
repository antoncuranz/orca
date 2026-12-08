#!/usr/bin/env bash
# Vendors antoncuranz/orca-git-log-panel into resources/plugins/launch and refreshes its hash.
# The script stages the result; review and commit it afterwards.
# Usage: fork/sync-bundled-git-log-plugin.sh [ref]   (default: main)
set -euo pipefail

REPOSITORY=https://github.com/antoncuranz/orca-git-log-panel.git
PLUGIN_KEY=antoncuranz.git-log
REF="${1:-main}"

cd "$(git rev-parse --show-toplevel)"
destination="resources/plugins/launch/$PLUGIN_KEY"
worktree="$(mktemp -d)"
trap 'rm -rf "$worktree"' EXIT

git clone --quiet "$REPOSITORY" "$worktree/plugin"
git -C "$worktree/plugin" checkout --quiet "$REF"
commit="$(git -C "$worktree/plugin" rev-parse HEAD)"

rm -rf "$destination"
mkdir -p "$destination"
git -C "$worktree/plugin" archive --format=tar "$commit" | tar -x -C "$destination"

# Ship runtime files only: tests use node:test, and docs/CI are not part of the install.
rm -rf "$destination/.github" "$destination/scripts"
rm -f \
  "$destination/.gitattributes" \
  "$destination/.gitignore" \
  "$destination/AGENTS.md" \
  "$destination/CHANGELOG.md" \
  "$destination/CLAUDE.md" \
  "$destination/CONTRIBUTING.md" \
  "$destination/package.json" \
  "$destination/tsconfig.json"
find "$destination" -name '*.test.ts' -delete

# Why: the packaged-resource verifier requires an explicit publisher, while a v2 manifest may omit it.
node -e '
const { readFileSync, writeFileSync } = require("node:fs")
const manifestPath = process.argv[1]
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
manifest.publisher = "antoncuranz"
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n")
' "$destination/orca-plugin.json"

# Why: the fork pins plugin trees to LF, but the plugin ships CRLF; images must stay byte-exact.
printf '# Byte-hashed plugin tree: Git must not rewrite the image bytes.\nimages/** -text\n' \
  > "$destination/.gitattributes"
git add -A -- "$destination"
rm -rf "$destination"
git checkout -- "$destination"

node fork/update-bundled-plugin-hash.mjs
echo "Vendored $PLUGIN_KEY at $commit"
