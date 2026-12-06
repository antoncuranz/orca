# Orca fork: maintenance procedure

This repository is a fork of [stablyai/orca](https://github.com/stablyai/orca). The `fork` branch
holds the latest Orca release plus a small stack of fork commits. A tag `vX.Y.Z-fork.N` starts
`.github/workflows/fork-release.yml`. That workflow builds an Apple Silicon app and publishes it as
a GitHub release. The nix package in [antoncuranz/nix-config](https://github.com/antoncuranz/nix-config)
downloads that release.

Do this procedure when Orca publishes a new release. The target interval is every two weeks.

## Branches and commits

- `fork`: the default branch. Always the newest Orca release commit (`release: vX.Y.Z`) plus the fork commits below.
- `main`: a copy of Orca's `main`. The fork does not use it.
- `fork-backup/vX.Y.Z`: the script makes this branch before each rebase. It keeps the old state of `fork`.

The fork commits, oldest first:

1. `feat(plugins): open a file's diff between two commits with editor.openCommitDiff`.
   Adds the plugin host method `editor.openCommitDiff` (host API 1.11). The Git Log plugin
   (antoncuranz/orca-git-log-panel) calls it to open commit diffs in Orca's own diff tab.
   It edits Orca source files and can conflict during a rebase.
2. `ci(fork): ...` and `docs(fork): ...`: the release workflow, the rebase script and this file.
   These commits only add new files. They do not conflict.
3. `feat(fork): manage update settings` and `feat(fork): generalize managed settings` add
   the settings overlay and its UI. These source changes can also conflict during a rebase.
4. `feat(fork): keep fork builds off the upstream update feed` stops the in-app updater from
   offering stablyai/orca releases when the running app is a `vX.Y.Z-fork.N` build (see
   "Windows distribution" below). It edits two Orca source files and can conflict during a rebase.
5. `chore(fork): regenerate generated files`: the output of Orca's plugin generators.
   The script removes this commit before the rebase and makes it again after the rebase.
   Do not resolve conflicts in generated files by hand.
5. `feat(editor): backport Vim keybindings and update language servers` brings in
   [upstream PR #9755](https://github.com/stablyai/orca/pull/9755), recognizes Python stubs and
   Windows Python scripts, and limits Java servers to Metals v2 and IntelliJ IDEA. It touches editor and settings components
   in `src/renderer`, server discovery in `src/main/lsp`, and the corresponding defaults in `src/shared`.

## Update procedure

Do these steps in a clone of this repository. Node 24, pnpm (the version in `package.json`)
and the GitHub CLI (`gh`) must be available.

1. Check out the `fork` branch. Make sure that the working tree has no changes.
2. Run `fork/rebase-onto-release.sh`. Without an argument, it uses the newest Orca release.
   To use a different release, give its tag, for example `fork/rebase-onto-release.sh v1.4.290`.
3. If the script stops with a conflict, do the steps in "Conflicts" below. Then run
   `fork/rebase-onto-release.sh --finish`.
4. Read the output of the script. The last part shows two commands. Run them to push the branch and the tag.
5. Make sure that the "Fork Release" workflow run for the tag succeeds:
   `gh run list --workflow fork-release.yml --limit 1`.
6. Make sure that the GitHub release for the tag has the asset `orca-macos-arm64.zip`.

The nix-config repository finds the new release by itself. Its daily update workflow opens a pull
request with the new version and hash.

## Conflicts

A conflict can occur in any source-changing fork commit (the `editor.openCommitDiff`, the managed
settings or the update-feed commit). Orca changed a file that the commit also changes. Use these rules:

- Keep all of Orca's new code. Add the fork change again on top of it.
- Keep the behavior of the fork change the same. The table below gives the purpose of each file.
- If Orca already added its own `editor.openCommitDiff` or an equal method, stop. Do not merge.
  Report it to the owner of the fork. The fork commit may no longer be necessary.
- If Orca added its own host API 1.11, change the fork method to the next free minor version.
  Change `since` in `plugin-host-api-editor-commit-diff.ts`. Rename `plugin-host-api-1-11.ts` and
  its constant to that version. Update the imports in `plugin-host-api-releases.ts` and
  `plugin-host-version.ts`.

| File                                                                         | Purpose of the fork change                                               |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `src/shared/plugins/workers/plugin-host-api-editor-commit-diff.ts`           | Defines the method and its parameters (new file).                        |
| `src/shared/plugins/workers/plugin-host-api-1-11.ts`                         | Release floor of host API 1.11 (new file).                               |
| `src/shared/plugins/workers/plugin-host-api-worker-actions.ts`               | Adds the method to the worker method table.                              |
| `src/shared/plugins/workers/plugin-host-api-releases.ts`                     | Adds the 1.11 release floor to the version table.                        |
| `src/shared/plugins/installation/plugin-host-version.ts`                     | Adds the 1.11 release floor to the schema version list.                  |
| `src/shared/plugins/view/plugin-view-protocol.ts`                            | Adds the `open-commit-diff` request from the main process to the window. |
| `src/main/plugins/view/plugin-host-renderer-actions.ts`                      | Sends that request to the window.                                        |
| `src/main/plugins/workers/host-api/plugin-host-workspace-method-bindings.ts` | Connects the method to that request.                                     |
| `src/renderer/src/components/plugins/view/plugin-view-host-actions.ts`       | Opens the diff tab with Orca's `openCommitDiff`.                         |
| `src/renderer/src/components/plugins/view/plugin-view-request-handler.ts`    | Sends the request to the handler above.                                  |

The `feat(fork): keep fork builds off the upstream update feed` commit conflicts only around the
early returns it adds after the `!app.isPackaged` checks in `src/main/updater/lifecycle/updater-scheduling.ts`
(`runBackgroundUpdateCheck`) and `src/main/updater/lifecycle/updater-menu-checks.ts`
(`checkForUpdatesFromMenu`): keep Orca's code, then re-add each `isForkReleaseBuild(app.getVersion())`
early return. `src/shared/updater/fork-release-build.ts` is a new file and cannot conflict. If
Orca ever publishes its own fork-feed support, stop and report; the fork commit may no longer be
necessary.

After you resolve a conflict, run `git add <files>` and `git cherry-pick --continue`.
To cancel, run `git cherry-pick --abort` and `git reset --hard fork-backup/vX.Y.Z`.
The branch `fork-backup/vX.Y.Z` keeps the old state.

## Checks

`fork/rebase-onto-release.sh --finish` runs `pnpm check:changed` against the release commit.
Do not push if a check fails. Fix the cause and commit it with `git commit --fixup <fork commit>`.
Then run `GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash <release commit>`.
Then run `fork/rebase-onto-release.sh --finish` again.

## Add a new fork change

1. Make the change as a new commit below `chore(fork): regenerate generated files`.
2. If the change affects generated files, run `fork/rebase-onto-release.sh --finish`.
3. Add the commit and its files to the lists in this file.

Keep fork changes small. Prefer new files to edits of Orca files. Each edit of an Orca file can cause a conflict on a later rebase.

## Managed settings

The fork reads `~/.config/orca/managed-settings.json` on startup. Each JSON attribute overrides
that setting in the active profile; nested objects merge recursively and arrays replace the saved
array. Values are not schema-validated: use setting names and values supported by that Orca version.
Remove an attribute to reveal the saved profile value. Conflicting settings writes are rejected.
The automatic update controls indicate when they are managed; other settings may appear editable.
Invalid JSON is ignored and reported in the main process log. Restart Orca after changing the file.
Do not put secrets in the file. `ORCA_MANAGED_SETTINGS_FILE` can override the path.

## File editor

- Select **Vim** under **Settings → Editor → Editor keybindings** to use modal editing.
- Orca uses Pyright for `.py`, `.pyi`, and `.pyw` files in local workspaces. Install
  `pyright-langserver` on Orca’s PATH, then restart Orca.
- For local Java workspaces, select **Metals v2** or **IntelliJ IDEA** under **Settings → Editor → Java language server**.
  Previous JDT LS and Lathe selections fall back to Metals v2.
