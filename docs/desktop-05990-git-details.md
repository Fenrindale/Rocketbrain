# Desktop 0.599.0: the smaller parts of Git

Most rows and buttons of the Git windows that were grey now work, as IntelliJ IDEA 2026.3 has them. They are the same in both modes unless it says otherwise. What acts differently from 0.598.0 without anything being changed is marked with *.

## Log and history

- **Collapse Linear Branches** and **Expand Linear Branches** (Sort): of a straight part of the history only its two ends stay, with a dashed line between them. A commit that has a branch, a tag or HEAD stays too. Going to a commit that is inside opens the whole log again.
- **Columns > GPG Signature**: a sign for each signed commit, with the signer and the key in its tooltip. Git checks the commits in sight, so a log without the column costs nothing.
- Names of issues in the **titles** of commits are links *, by the patterns of Settings > Version Control > Issue Navigation. `fixup!` and `squash!` lead to the commit they are for.
- **View Options > Show Details** of a history shows the message and the data of the commit below the list.
- **Show Repository at Revision** opens the files of the project as they were at that commit, in a tool window of its own, **Repositories**. Each commit has a tab. Files open read-only; Compare with Local compares one with the file of today.
- **Compare with 'main'** opens a tab of the editor *. **Show Diff with Working Tree** of a branch opens the Changes window *.

## Changes of a commit

In the menu of the files of a commit:

- **Extract Selected Changes to Separate Commit…** asks for a message and puts the chosen changes into a commit right after that one, with its author and date. Your files and what you have staged are not touched.
- **Drop Selected Changes** takes them out of the commit. It needs a working tree without local changes, and stops like a rebase when a later commit needs what was dropped.
- Both are there for commits that are not pushed, and the message that follows has **Undo**.
- **Create Patch…** makes a patch of the chosen files only. In Patch File Settings, **Base path** and **Encoding** work.

## Merge, rebase and revert

- When a merge, a rebase, a cherry-pick or a revert stops at conflicts, **Conflicts** opens by itself *. Closed with files left, a message offers Resolve….
- A stopped revert shows `Reverting in main` in the title bar, with Resolve Conflicts… and **Abort Revert**. Abort Revert is also in the Git menu and in the Branches popup.
- **--interactive** of Rebase… goes on with the window Rebasing Commits. With `--autosquash` the fixups already stand below their commits there. It does not go together with `--rebase-merges`.
- **Fixup…** and **Squash Into…** give Commit an arrow with **Commit and Rebase…**, which opens Rebasing Commits after the commit.
- A merge commit that leaves changed files out asks first *.
- **Validate** of Reset Head shows the files and the message of the commit that was typed.

## Patches and shelves

- **Apply Patch**: files that do not fit open a merge window, one after the other, with the local version, the result and the patched version. **Abort…** takes the whole patch back, skips that file, or goes on. New files are added to Git *. Such a merge needs a patch that Git wrote; for others the patch is refused as a whole, as before.
- **Change Directory Paths**: leave out leading folders of the names in a patch, give them back, or map them to a folder of the project. A file that is not there has no tick and a link to choose its folder.
- **Group By** (Ctrl+Alt+P, Ctrl+Alt+M) in Rollback Changes, Shelve Changes, Apply Patch and the Stash tab.
- **Rollback…** works in Shelve Changes, and Stash Changes has the history of commit messages.

## Files and branches

- Files that **Git ignores** have the rows the original gives them: Add puts one under Git anyway, Commit and Show History are off. In the Commit window a double click opens such a file *, and its menu has Delete and Add to VCS.
- Compare with Branch or Tag… and Rollback… are on for files that Git does not know yet. A branch without the file says so in the tab.
- The Branches popup can be made larger at its lower right corner and keeps that size until **Restore Popup Size**. Select Branch to Compare has the same settings.
- **Copy Branch Name** is in VCS Operations. A locked worktree has a lock behind its name.
- **Delete Changelist** is on for the only changelist, where it does nothing, as in the original.
- After a commit the message reads `2 files committed`, with a link to edit its text *.

## Settings and the status bar

- **File Status Color** of Settings > Version Control > File Status Colors can be turned off for a status. Its files then have the color of other text. This is written to `workbench.colorCustomizations` with the transparency `fe`.
- IntelliJ IDEA mode and DataGrip mode each keep their own choice of **status bar widgets**. At first both have what is shown now.

## Where Rocketbrain differs

- A merge is not committed by itself when its last conflict is solved; the Commit window has its message.
- The colors of the file statuses are chosen with the color field of the system. The color window of the original was not recorded.
- Change Directory Paths is off in Unshelve Changes: shelved files go back to where they were.

## Not done yet

The checks before a commit, several repositories in one window, GitHub and GitLab, the staging area, and changes of one file in several changelists.

## Not observed in the original

- The sign of a signed commit, the links in the tooltip of an annotation, VCS Operations in a folder without Git, and the log of a repository outside the project.
- Whether the original commits a merge by itself after the last conflict.

Everything else above was watched in IntelliJ IDEA 2026.3 with a small repository. The clipboard was not used.

## Tests

- `test/git-commit-changes.test.js`, `test/git-log-data.test.js`, `test/git-patch.test.js`: Git itself, on repositories on disk.
- `test/desktop-git-details.test.js`, `test/desktop-git-details-dialogs.test.js`, `test/desktop-git-revert-state.test.js`: the windows, with a real repository behind them. Only the answers of a signature check stand for those of Git: no key was made.
- `test/desktop-git-widget.test.js`, `test/desktop-git-changes-window.test.js`, `test/desktop-git-branch-widget.test.js`, `test/desktop-workbench-file-status-colors.test.js`: ignored files, the Repositories window, the widgets of each mode and the colors.

## Installed build

This version is published together with 0.602.0. In the isolated installation of the [Windows x64 build 53319867286](https://github.com/Fenrindale/Rocketbrain/actions/runs/53319867286), with the Git of this computer, **24 checks** passed: collapsed branches and links of the log, chosen changes as a commit of their own with Undo, the files of the project at a commit, two branches compared, a revert that stops and is aborted, the menu of an ignored file, and the color of a status.
