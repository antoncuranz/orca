# Orca fork: maintenance procedure

This repository is a fork of [stablyai/orca](https://github.com/stablyai/orca). The `fork` branch
holds the latest Orca release plus a small stack of fork commits. A tag `vX.Y.Z-fork.N` starts
`.github/workflows/fork-release.yml`. That workflow builds an Apple Silicon app and a portable
Windows x64 app and publishes both as one GitHub release. The nix package in
[antoncuranz/nix-config](https://github.com/antoncuranz/nix-config) downloads the macOS asset;
Windows installs and updates through `fork/install-windows.ps1`.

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
5. `ci(fork): release a portable Windows x64 build` extends the release workflow with a Windows
   job and adds `fork/install-windows.ps1`. It only adds new files. It does not conflict.
6. `chore(fork): regenerate generated files`: the output of Orca's plugin generators.
   The script removes this commit before the rebase and makes it again after the rebase.
   Do not resolve conflicts in generated files by hand.
7. `feat(editor): backport Vim keybindings and update language servers` brings in
   [upstream PR #9755](https://github.com/stablyai/orca/pull/9755), recognizes Python stubs and
   Windows Python scripts, and limits Java servers to Metals v2 and IntelliJ IDEA. It touches editor and settings components
   in `src/renderer`, server discovery in `src/main/lsp`, and the corresponding defaults in `src/shared`.
8. `feat(fork): bundle the Git Log plugin` vendors antoncuranz/orca-git-log-panel into
   `resources/plugins/launch/antoncuranz.git-log` and lists it in `bundled-plugins.json`.
   Upstream trusts bundled bytes only from the `stablyai` publisher, so this commit also allows
   the `antoncuranz` publisher in two source files and skips bundled plugin sources in the
   lint and changed-code gates. The vendored files are new and do not conflict.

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
   `gh run list --workflow fork-release.yml --limit 1`. The release is published only when the
   macOS and the Windows job both succeed. If only the Windows job failed, rerun it instead of
   re-tagging: `gh run rerun <run-id> --failed`.
6. Make sure that the GitHub release for the tag has the assets `orca-macos-arm64.zip`,
   `orca-windows-x64.zip` and `orca-windows-x64.zip.sha256`.

The nix-config repository finds the new release by itself. Its daily update workflow opens a pull
request with the new version and hash.

## Conflicts

A conflict can occur in any source-changing fork commit (the `editor.openCommitDiff`, the managed
settings, the update-feed or the bundled plugin commit). Orca changed a file that the commit also changes. Use these rules:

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
| `src/main/plugins/bootstrap/plugin-bundled-bootstrap.ts`                     | Allows the fork publisher in bundled installs.                           |
| `src/main/plugins/installation/plugin-install-trust.ts`                      | Trusts the fork publisher for bundled installs.                          |
| `src/shared/plugins/catalog/fork-bundled-plugin-publishers.ts`               | Allowlist of bundled publishers (new file).                              |
| `.oxlintrc.json`                                                             | Keeps bundled third-party sources out of lint.                           |
| `config/scripts/preflight/changed-checks/check-changed-code-quality.mjs`     | Skips bundled third-party sources in the changed-code quality gate.      |
| `config/scripts/static-analysis/react-doctor/check-react-doctor-changed.mjs` | Skips bundled third-party sources in the React Doctor changed gate.      |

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

## Windows distribution

### Release architecture

The release workflow builds the two platforms in parallel and one `release` job publishes every
asset after both succeed, so a failed platform never produces a release with missing assets:

| Job             | Runner         | Output                                                  |
| --------------- | -------------- | ------------------------------------------------------- |
| `build-macos`   | `macos-15`     | `orca-macos-arm64.zip` (ad-hoc signed, unpacked `.app`) |
| `build-windows` | `windows-2022` | `orca-windows-x64.zip` + `orca-windows-x64.zip.sha256`  |

The Windows job mirrors the macOS job (same install, build and versioning) and packages with
`electron-builder --win dir --x64 --publish never`, then zips the unpacked app directory with the
application files at the archive root and writes a `sha256sum`-style checksum file. The build is
unsigned; the fork has no Windows code-signing certificate. The Windows job also builds the
native CLI launcher and agent hook (`pnpm build:release` covers them via `build:native`).

### Install

On the Windows PC (no administrator rights, no Node.js, no build tools; PowerShell 5.1 or newer):

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/antoncuranz/orca/fork/fork/install-windows.ps1 -OutFile install-windows.ps1
powershell -ExecutionPolicy Bypass -File install-windows.ps1
```

The script installs into `%LOCALAPPDATA%\Programs\Orca-Fork`, verifies the release checksum,
creates a Start Menu shortcut ("Orca-Fork"; add `-DesktopShortcut` for a desktop one) and leaves
the previous version at `%LOCALAPPDATA%\Programs\Orca-Fork.rollback`.

### Update and rollback

Run the same script again: it finds the latest `vX.Y.Z-fork.N` release that carries
`orca-windows-x64.zip`, skips the download when that version is already installed, asks you to
close a running Orca, and swaps the directory while keeping the old one as the rollback.

- Pin a version: `powershell -ExecutionPolicy Bypass -File install-windows.ps1 -Version 1.4.281-fork.4`
- Restore the previous version: `powershell -ExecutionPolicy Bypass -File install-windows.ps1 -Rollback`
- Install elsewhere: `-InstallDir D:\Tools\Orca-Fork`

A failed download, checksum mismatch or interrupted swap leaves the installed app untouched; the
script restores the previous installation if the swap itself fails.

### Installation and application data locations

| Path                                               | Content                                      |
| -------------------------------------------------- | -------------------------------------------- |
| `%LOCALAPPDATA%\Programs\Orca-Fork`                | Application binaries (replaced on update)    |
| `%LOCALAPPDATA%\Programs\Orca-Fork.rollback`       | Previous version (one level, for rollback)   |
| `%APPDATA%\Orca`                                   | Settings, profiles, session data (untouched) |
| `%USERPROFILE%\.config\orca\managed-settings.json` | Managed settings override (untouched)        |

Updates never read or write the application-data paths.

### Updater isolation

Fork builds never consult stablyai/orca's update feed: `feat(fork): keep fork builds off the
upstream update feed` makes every in-app update check (automatic and "Check for Updates...")
report "no update" when the running version is `X.Y.Z-fork.N`. Updates come from the install
script instead. This protects macOS and Windows fork builds alike. Orca's release picker
("Switch to a specific release") can still install an upstream build when used deliberately.

### Corporate application control

The Windows build is unsigned. SmartScreen shows an "unknown publisher" warning on first run
("More info" → "Run anyway"), and AppLocker/WDAC policies that require signed executables will
block it — the fork cannot work around such policies, since code signing needs a certificate the
fork does not have. The installer itself needs no elevation and writes only per-user paths, but
downloading via PowerShell may be restricted by policy; in that case download
`orca-windows-x64.zip` manually and extract it into `%LOCALAPPDATA%\Programs\Orca-Fork`.

## Bundled Git Log plugin

The app ships antoncuranz/orca-git-log-panel as a bundled plugin, so a fresh install has it
without `orca plugin install`. The source is vendored at
`resources/plugins/launch/antoncuranz.git-log` and listed in
`resources/plugins/launch/bundled-plugins.json` under the key `antoncuranz.git-log`.

To update it, run `fork/sync-bundled-git-log-plugin.sh [ref]` (default `main`), then commit the
changed files. The script copies the plugin's runtime files, normalizes its CRLF checkout to LF
(the images keep their bytes), and recomputes the index hash with
`fork/update-bundled-plugin-hash.mjs`. The packaged app verifies that hash in
`verify-packaged-plugin-resources.cjs`.

A bundled plugin installs on startup but does not bypass review: `Git Log` is a
`trusted-worker`, so enable it once under **Settings → Plugins**. After that it updates only with
Orca (`orca plugin update` reports it pinned).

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
