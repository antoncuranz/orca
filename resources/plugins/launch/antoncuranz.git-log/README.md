# Git Log for Orca

![Git Log for Orca: commit graph and right-click menu to squash, fixup or drop commits](images/cover.png)

An [Orca](https://www.onorca.dev) plugin that adds a full **Git Log** view to Orca:
a colored commit graph with branch and tag labels, author/date/hash columns, filters, a branch tree,
a details pane with file diffs, and a right-click menu to rewrite history on a multi-selection.

![Git Log with a multi-selection and its context menu](images/log-dark.png)

![Side-by-side diff of a changed file](images/diff-dark.png)

![Interactive rebase dialog](images/rebase-dark.png)

![Light theme](images/log-light.png)

## Features

- **Commit graph**: lanes colored per branch as in JetBrains IDEs (a branch based on another one, and
  each merged side branch, gets its own color), merges, ref labels (`origin & main`, tags, HEAD), commits not
  reachable from HEAD are dimmed.
- **Filters**: text or hash (with regex `.*` and match case `Cc`), Branch, User, Date and Paths. The
  log opens on the current branch (HEAD); clear the Branch filter or click **Show all** for every branch.
- **Branch tree**: Local, Remote and Tags; click a branch to show only its commits (click it again, or
  **Show all**, to see every branch; Ctrl+click to show several), double-click it or use its locate
  button to jump to its latest commit, right-click to check it out. The shown branches are highlighted.
  Branches named with slashes (`feature/auth`) are grouped in folders. Right-click a branch to check it
  out, merge it into the current branch, rebase the current branch onto it, rename or delete it.
- **Fetch and Push**: right-click **Remote** (or a remote) in the branch tree for **Fetch All Remotes**,
  which runs `git fetch --all --prune`. Right-click the current branch (or HEAD) for **Push**: it lists
  the commits to send, lets you pick the remote and the remote branch (publishing a new branch sets its
  upstream), and warns before a force push (`--force-with-lease`) when the remote has commits you do
  not have.
- **Safe checkout**: with uncommitted changes, choose to stash them first or carry them over.
- **Details pane**: message, author, committer, refs and parents of the selected commit, and its changed
  files as a folder tree drawn like Orca's Source Control: file type icons, status letters in Orca's git
  colors, lines added and removed per file (single-child folders joined, file counts, fold/unfold,
  expand/collapse all). When the log and details area (the branch pane not counted) is narrower than
  768 pixels, the pane moves under the log.
- **Diff viewer**: on Orca builds that offer `editor.openCommitChanges`, single-click a commit to select it and
  double-click to open a replaceable preview diff. Click a changed file to preview it or double-click
  the file to keep its diff open. Press Enter on a commit or file to open a permanent diff. Use
  **Open file** in Orca's individual commit diff to jump to the file in the current checkout.
  On older builds, click a changed file to open what the commit changed
  in its own editor tab, side by side or unified, with changed words highlighted. Toggle **Whole file** for full context,
  jump between changes with F7 / Shift+F7 and between files with Alt+↑ / Alt+↓. Where a tab cannot open
  (no local workspace), it shows over the log instead and Esc closes it.
  Merge commits are compared with their first parent. On an Orca that offers the plugin method
  `editor.openCommitDiff` (host API 1.11), the file opens in Orca's own diff tab instead, with syntax
  highlighting and line comments; a multi-commit selection shows as one diff there too.
- **Selection**: click, drag, Ctrl/⌘-click, Shift-click, arrows, Page Up/Down, Home/End, Ctrl+A. The details
  pane lists the files changed by the selection. Your selection, filters and collapsed folders are
  restored when you switch back to Git Log.
- **Right-click menu** with icons (or Shift+F10):
  - Copy Revision Number (Ctrl+C), Cherry-Pick, Create Patch… (`git format-patch` of the selection,
    oldest first, saved to a file or copied to the clipboard)
  - Checkout Revision, checkout a branch at that commit, check out a remote branch as local
  - Reset Current Branch to Here… (soft / mixed / hard / keep), Revert Commits, Undo Commit
  - Edit Commit Message…, Fixup, Squash Commits…, Drop Commits, Interactively Rebase from Here…
  - New Branch…, New Tag…
- **Undo** banner after each rewrite (resets back to the previous HEAD with `--keep`).
- Commits already pushed to a remote branch trigger a warning before they are rewritten.
- Live refresh when the repository changes (commits, checkouts, fetches, rebases from a terminal).

## Where it shows

- **Right sidebar panel** "Git Log": a compact layout that drops columns as the panel narrows.
- **Editor tab**: run **Git Log: Open in Editor Tab** from the command palette for the full-width layout with the branch tree. It opens a small anchor file,
  `.orca-git-log.gitlog`, at the workspace root; the plugin adds it to `.git/info/exclude` so it never
  shows up as untracked. Diff tabs open similar files from a .orca-git-log/ folder (the newest 40
  are kept), excluded the same way.

## Install

```sh
orca plugin install https://github.com/emamalet/Orca-git-log-panel
```

Requires Orca 1.4.248 or later and `git` on the `PATH` (or set **Git executable** in the plugin
settings). The plugin runs as a `trusted-worker`: it starts `git` with your user account.

### Develop

```sh
orca plugin dev load .          # prints a fingerprint; re-run with --approve <fingerprint>
orca plugin test .              # worker and graph tests on temporary repositories
orca plugin validate .
orca plugin shot local.git-log --panel log
node scripts/check-release.mjs  # version bump + changelog entry, required on main
```

Contributions are welcome: read [CONTRIBUTING.md](CONTRIBUTING.md) first (every change to `main`
ships as a new version with a changelog entry).

## How history rewriting works

Squash, fixup, drop, reword and the interactive rebase dialog all run `git rebase -i --autostash`
with a generated todo list (`GIT_SEQUENCE_EDITOR`) and messages written to a file, so no editor ever
opens. The selection must be a run of non-merge commits on the current branch. If the rebase stops on
a conflict it is aborted, and the branch is left exactly as it was.

## Limitations

- Local workspaces only: SSH and paired-host workspaces are not supported yet. WSL folders opened from
  Windows (`\\wsl.localhost\...`) work through Git for Windows, which is slower there than inside WSL.
- The diff viewer is read-only, and very large diffs are cut after 20,000 lines.
- Conflicts during a rewrite, cherry-pick or revert are not resolved in the panel; the operation is
  aborted (or, when Git is left mid-operation by a terminal command, a banner says so).
- When several workspaces share the same name and branch, the panel matches the focused one through
  its terminal titles; if that is not enough it asks you to pick, and remembers the choice.

## License

MIT
