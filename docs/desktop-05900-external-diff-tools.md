# Desktop 0.590.0: external diff and merge tools

Settings > Tools > Diff & Merge > External Diff Tools works. Programs of your own, such as Meld, KDiff3 or WinMerge, compare and merge files in place of the comparison tab and the [merge window](desktop-05890-merge-window.md). The behaviour was compared with IntelliJ IDEA 2026.3. What was not seen there is listed at the end.

## The page

- **Enable external tools** turns everything on this page on and off. It is off at first.
- **Configure external tools** lists the programs in the groups Diff tool and Merge tool. Add (Alt+Insert), Remove (Delete) and Edit (Enter or a double click) change them. A tool that a file type uses cannot be removed. A new name goes to its file types as well.
- **The table of file types** says which tool a file goes to. `Default` stands for all types that have no row. `Built-in` is the window of Rocketbrain. The types are those of Editor > File Types, with the patterns that were added there.

| In the window of a tool | What it does |
| --- | --- |
| Program path | A path, or a name on the PATH. The name of the tool follows it until you write one. |
| Argument pattern | `%1` is the left file, `%2` the right one, `%3` the version both come from and `%4` the result of a merge. An argument that is nothing but a file that is not there falls away. Quotation marks keep blanks together. |
| Trust process exit code | For merge tools. The conflict is resolved when the program ends with 0. |
| Test Diff, Test Three-Side Diff, Test Merge | Start the program with sample files and show the command, what it writes and how it ended. |

The settings are `rocketbrain.externalDiff.enabled`, `.tools` and `.associations`. They belong to the user: a project cannot name a program to run.

## Comparisons

- Show Diff in the Git windows, Compare with Branch, Compare with the repository version, the comparisons of the shelf and of patches, two chosen files, the difference of a failed test and the text of a console beside the clipboard go to the program.
- A file of the working tree is given as it is, so that it can be changed in the program. Text that is not saved is saved first. The other side is a temporary file such as `before_Uses.java`. A revision has the line ends that the working tree would have.
- With several chosen files the program starts for each of them. More than ten are asked about first. Files whose type has `Built-in` open in one tab, one behind the other.

## Merges

- Resolve Manually in the Conflicts window starts the program with yours, theirs, the version both come from, and the file itself for the result.
- With a trusted exit code, 0 resolves the file and anything else gives the merge up. Else a window asks while the program runs: Mark as Resolved or Revert.
- A resolved file goes into the index at once, and the program starts for the next file. The Conflicts window closes after the last one.
- A file that one side deleted has nothing to merge. Accept a side for it as before.

## Programs with windows

External Tools of [0.550.0](desktop-05500-external-tools.md) and run configurations started Windows programs hidden. For most programs that only kept a console from flashing up, but a program such as Notepad stayed invisible. A program that opens windows is now started so that they show. One with a console is still started without its window.

## Where Rocketbrain differs

- Revert gives the file the bytes that it had before the program started. In the original the text of the program was still on the disk.
- When a trusted program ends with 0 but has left the file as it was, Rocketbrain asks. Some programs hand the files to a window that is open already and end at once.
- A program starts in its own folder and not in that of the IDE.
- The temporary files stay until the window of Rocketbrain closes, because a program may read them late. What was left behind goes after three days.
- In a workspace that is not trusted, comparisons stay in the tab, and a merge or a test does not start.
- These stay in the windows of Rocketbrain: Compare with Clipboard in the menu of an editor, Local History, the comparison when a file cannot be saved, Compare Contents in the merge window, and every preview of a change that Rocketbrain is about to make.

## Not observed in the original

The name of the right file when two commits are compared, how the built-in comparison is opened while a tool is set, folders, deleted files, binary files and very many files. The question about more than ten files is ours.

Rocketbrain was tried with small programs made for the tests. Meld, KDiff3, WinMerge and Beyond Compare themselves were not tried.

## Tests

- `test/external-diff.test.js`: the pattern, line ends, the files of a conflict, Revert, the tests of a tool and several files, with real programs and repositories on disk.
- `test/desktop-external-diff.test.js`: the page, the window of a tool, which comparison goes where, and the end of a merge.
- `test/desktop-git-conflicts.test.js`: a merge of three files through a program.

## Installed build

This version is published together with 0.592.0. In the isolated installation of the [Windows x64 build 53216987705](https://github.com/Fenrindale/Rocketbrain/actions/runs/53216987705), **31 checks** passed with a program made for this test: the page with its two tests, comparisons of one file and of several, and merges that the program resolves, gives up or takes back.
