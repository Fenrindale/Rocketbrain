# Git Log and Commit tool windows: source round

Reference: [IntelliJ IDEA 2026.3 Log tab](https://www.jetbrains.com/help/idea/log-tab.html?keymap=primary_emacs), [Commit and push changes](https://www.jetbrains.com/help/idea/commit-and-push-changes.html), and [Version Control window](https://www.jetbrains.com/help/idea/version-control-tool-window.html).

## Reference contract

The Git Log tool window (`Alt+9`) has a Branches pane on the left, a Commits pane in the center, and Changed Files and Commit Details on the right. The Commit tool window (`Alt+0`, with `Ctrl+K` opening commit controls) lists local changes, provides stage/unstage and diff entry points, accepts a commit message, and opens the final commit action. The reference also supports partial hunks, changelist commit, detailed commit checks, branch operations, filters, push review, and flexible tool-window placement.

## This source round

`src/vcs/git-tool-window-model.js` observes local workspace Git repositories, their branches and bounded commit history. It binds the selected commit to its changed files and text diff, and reads staged/unstaged status with a repository, HEAD, branch, status and index fingerprint. Stage, unstage and commit actions recheck the current repository and fingerprint. Commit uses the reviewed staged index, checks `git diff --cached --check`, and invokes ordinary `git commit` so configured hooks still run. Changed paths are constrained to the current repository and passed as literal Git arguments.

`src/vcs/git-tool-windows-vscode.js` renders distinct Git Log and Commit webview views. The Log source layout places Branches, Commits, Changed Files and Commit Details in the reference order. The Commit source layout provides staged/unstaged file lists, stage/unstage and diff buttons, a commit message, reviewed commit action, and persistent Show staged/unstaged and double-click Diff/Source options. Opening current source checks the real path stays within the selected repository. Both views support a local repository selector and refresh.

## Application integration

`src/extension.js` registers `registerGitToolWindows(context,vscode)` next to the existing VCS registrations for the standalone app and disposes it with the extension.

`package.json` contributes separate `type: webview` view IDs: `rocketbrain.gitLog` in the bottom Git Log panel and `rocketbrain.gitCommit` in the left Commit side container. In Java mode, the desktop routes `Alt+9` and `Alt+0` to the respective show commands and `Ctrl+K` to Commit. The source command IDs are `rocketbrain.vcs.log.show`, `rocketbrain.vcs.commit.show`, `rocketbrain.vcs.log.refresh`, and `rocketbrain.vcs.commit.refresh`. The Java rail, View | Tool Windows, Git menu and title refresh entries are wired in source. Actual installed placement remains to be checked.

## Scope and verification

The history is capped at 120 commits and 500 refs per view refresh. One workspace-root repository per folder is discovered; nested repositories are not scanned. The UI does not yet reproduce Git graph lanes, all filters, branch mutations, partial hunk commit, changelist selection, push review, CI status, multi-repository synchronization, or the full IntelliJ commit-check options. The staged Git index is the unit of commit; the view does not silently stage other files. A hook can change the repository during commit, so a failed hook requires refresh and review.

`node --test test/git-tool-windows.test.js` uses a disposable local Git repository to verify Log structure, exact commit/file lookup, stage/unstage, stale-view rejection, commit, and view message routing. This is source-level and fixture verification. Neither IntelliJ IDEA nor a newly installed Rocketbrain build was clicked for this round; same-condition UI parity remains unverified.
