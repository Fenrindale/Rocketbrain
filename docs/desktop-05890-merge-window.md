# Desktop 0.589.0: the merge window and the Conflicts window

This version finishes the merge window of [0.382.0](desktop-03820-git-conflicts.md). The behaviour was compared with IntelliJ IDEA 2026.3 on a merge of three files. What was not seen there is listed at the end.

## The merge window

- **Undo and Redo.** Taking a change, ignoring it, Apply Non-Conflicting Changes and Resolve Simple Conflicts are each one step of Undo. The text and the state of the changes come back together.
- **Compare Contents** opens two of the four texts beside each other in a window over the merge window: Left and Middle, Right and Middle, Left and Right, Base and Left, Base and Middle, Base and Right. The result can be changed there. F4 goes to the line in the file.
- **Collapse Unchanged Fragments** folds the lines that are farther from every change than Settings > Tools > Diff & Merge > Context lines. The three sides fold together. A wave stands in place of the lines, and pressing it shows them again.
- **Resolve Simple Conflicts** takes all changes that meet no other and resolves the conflicts whose sides changed different words. A conflict that resolves this way has a button of its own beside the result.
- **Revert Conflict Resolution** starts the file over, after a question.
- **Highlighting Differences** marks the changed words or the whole lines. **Ignore Differences** passes over blanks at the ends of lines or all blanks. The differences are then looked for again, so the window asks first when something was done already.
- **Show Details** lists the commits that a side brought, with their messages and files. Filter by conflicted file is on at first.
- A settled change has dotted lines above and below in place of its colour. The places of the open ones stand beside the scroll bar. When nothing is left the window says `All conflicts resolved`.
- **Compare with Clipboard** in the menu of an editor compares the selection, or the whole text, with the clipboard.
- Apply Changes asks when changes are left. The file then gets the text of the Result pane as it is.

## The Conflicts window

- The window keeps how far each file has come. A file that was opened has a badge such as `2/3`, and opens again where it was left.
- Accept, Apply Changes and Resolve All Simple Conflicts write a resolved file to the working tree and move it to the group Resolved. Review Changes or a double click opens it once more, and with every file resolved only the double click is left; closing that window with Escape leaves the file as it was.
- After Apply Changes the merge window of the next file opens by itself.
- Accept and Finish marks the files resolved for Git, that is, it adds them to the index. Close does the same for the files that are resolved and leaves the others in conflict. It asks first when a file is resolved only in part.

## Settings > Tools > Diff & Merge

- **Automatically apply non-conflicting changes**: a file that is opened for the first time starts with them applied. Setting `rocketbrain.merge.applyNonConflicting`.
- **Automatically resolve conflicts in import statements**: a conflict of nothing but import lines of Java, Kotlin or Groovy takes what each side added and loses what each took away. Two classes with one simple name are left to you. Setting `rocketbrain.merge.resolveImports`.

Both are off at first.

## Where Rocketbrain differs

- A file that is resolved only in part is not written to the disk by Resolve All Simple Conflicts. Its text stays in the Conflicts window until the file is resolved or saved with Save and Close.
- During a rebase Show Details lists the commit that is applied for Yours, and for Theirs the commits of the branch it goes onto. During a cherry-pick Theirs is the picked commit. These ranges are our choice.
- At most 1,000 commits are listed for a side.
- Resolve Simple Conflicts leaves a conflict to you when the two sides changed words that touch each other. In the original one such line, where one side had changed only the blanks, was merged with odd blanks.
- The import rules are our own. In the example that was tried in the original, its setting resolved nothing.
- Breadcrumbs and Help in the Settings menu are disabled. External diff and merge tools came with [0.590.0](desktop-05900-external-diff-tools.md).

## Not observed in the original

What Save and Close leaves in the Conflicts window, pressing a folded place, Show Details during a rebase or a cherry-pick, and Filter by conflicted file with several commits.

## Tests

- `test/merge3.test.js`: the differences with and without blanks, the words, the import rules.
- `test/git-conflicts.test.js`: the versions, the commits of each side during a merge, a cherry-pick and a rebase, and finishing, in repositories on disk.
- `test/desktop-git-conflicts.test.js`: the two windows over a real merge, from the badges to the commit.
- `test/desktop-git-merge-window.test.js`: the merge window with the real editors of Code OSS: Undo, folding, comparing, blanks, Show Details and the settings.

## Installed build

This version is published together with 0.592.0. In the isolated installation of the [Windows x64 build 53216987705](https://github.com/Fenrindale/Rocketbrain/actions/runs/53216987705), with the Git of this computer, **41 checks** passed: the merge window with Undo, folding, comparing, blanks and Show Details, a file that is resolved in part, the Conflicts window up to Accept and Finish, and the two boxes of the settings.
