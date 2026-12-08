#!/usr/bin/env bash
# Moves the fork's commits onto an Orca release. See FORK.md for the whole procedure.
#
#   fork/rebase-onto-release.sh [vX.Y.Z]   replay the fork commits onto that release (default: latest)
#   fork/rebase-onto-release.sh --finish   regenerate generated files, commit them, run Orca's checks
#
# The first form stops on a conflict; resolve it, `git rebase --continue`, then run --finish.
set -euo pipefail

UPSTREAM_REPO=stablyai/orca
FORK_BRANCH=fork
REGENERATE_SUBJECT='chore(fork): regenerate generated files'
GENERATORS=(
  generate:plugin-schemas
  generate:plugin-author-typings
  generate:plugin-declarative-typings
  generate:plugin-declarative-runtime
  generate:plugin-authoring-skill-references
  generate:bundled-skill-guides
)

die() {
  echo "error: $*" >&2
  exit 1
}

cd "$(git rev-parse --show-toplevel)"

# Upstream release commits are titled `release: vX.Y.Z`; the newest one below HEAD is the fork's base.
release_commit() {
  git log -1 --format=%H --grep='^release: v[0-9]' HEAD
}

release_version() {
  git log -1 --format=%s "$1" | sed -E 's/^release: v//'
}

next_fork_tag() {
  local version="$1" n=1
  git fetch --quiet --tags origin 2>/dev/null || true
  while git rev-parse -q --verify "refs/tags/v$version-fork.$n" >/dev/null; do n=$((n + 1)); done
  echo "v$version-fork.$n"
}

finish() {
  [ "$(git branch --show-current)" = "$FORK_BRANCH" ] || die "check out the $FORK_BRANCH branch first"
  [ -z "$(git status --porcelain --untracked-files=no)" ] || die "commit or stash your changes first"
  local base version
  base="$(release_commit)"
  version="$(release_version "$base")"
  echo "== Installing dependencies for v$version"
  pnpm install --frozen-lockfile
  echo "== Regenerating generated files"
  for script in "${GENERATORS[@]}"; do pnpm -s run "$script" >/dev/null; done
  # Some generated files live in ignored folders (docs/reference), so stage tracked changes only.
  git add -u
  if git diff --cached --quiet; then
    echo "(generated files already match)"
  else
    git -c commit.gpgsign=false commit -q -m "$REGENERATE_SUBJECT" \
      -m "Output of the plugin generators for the commits above; fork/rebase-onto-release.sh drops and recreates this commit on every rebase."
  fi
  echo "== Running Orca's check gate against v$version"
  pnpm check:changed --base="$base"
  local tag
  tag="$(next_fork_tag "$version")"
  cat <<EOF

The fork is on v$version and passes Orca's checks. To publish it:

  git push --force-with-lease origin $FORK_BRANCH
  git tag $tag && git push origin $tag

The tag starts .github/workflows/fork-release.yml, which builds and releases the macOS app.
EOF
}

rebase_onto() {
  [ "$(git branch --show-current)" = "$FORK_BRANCH" ] || die "check out the $FORK_BRANCH branch first"
  [ -z "$(git status --porcelain --untracked-files=no)" ] || die "commit or stash your changes first"
  git remote get-url upstream >/dev/null 2>&1 ||
    git remote add upstream "https://github.com/$UPSTREAM_REPO.git"

  local target="${1:-}"
  [ -n "$target" ] || target="$(gh release view -R "$UPSTREAM_REPO" --json tagName --jq .tagName)"
  [[ "$target" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "not a release tag: $target"

  local base base_version
  base="$(release_commit)"
  [ -n "$base" ] || die "no 'release: vX.Y.Z' commit below HEAD"
  base_version="$(release_version "$base")"
  if [ "v$base_version" = "$target" ]; then
    echo "Already on $target; run: fork/rebase-onto-release.sh --finish"
    return
  fi

  # A shallow clone only needs the release commit itself; the fork commits carry their own parents.
  local depth=()
  [ "$(git rev-parse --is-shallow-repository)" = true ] && depth=(--depth=1)
  git fetch --quiet --no-tags ${depth[@]+"${depth[@]}"} upstream "refs/tags/$target:refs/tags/$target"

  # Leaves out the regenerate commit: --finish recreates it from the new release's generators.
  local commits
  commits=($(git rev-list --reverse --fixed-strings --invert-grep --grep="$REGENERATE_SUBJECT" "$base"..HEAD))
  local backup="fork-backup/v$base_version"
  git branch -f "$backup" HEAD
  echo "== Replaying ${#commits[@]} fork commits from v$base_version onto $target (backup: $backup)"
  git log --no-walk=unsorted --format='   %h %s' "${commits[@]}"

  # Cherry-pick, not rebase: it needs only each commit and its parent, so shallow clones work.
  git switch --quiet -C "$FORK_BRANCH" "$target"
  if ! git -c commit.gpgsign=false cherry-pick "${commits[@]}"; then
    cat >&2 <<EOF

A fork commit conflicts with $target. Resolve the conflicts (FORK.md lists what each commit
does), then run:

  git add <files> && git cherry-pick --continue
  fork/rebase-onto-release.sh --finish

To give up and restore the previous state:

  git cherry-pick --abort && git reset --hard $backup
EOF
    exit 1
  fi
  finish
}

case "${1:-}" in
  --finish) finish ;;
  -h | --help) sed -n '2,8p' "$0" ;;
  *) rebase_onto "${1:-}" ;;
esac
