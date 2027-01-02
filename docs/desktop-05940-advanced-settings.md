# Desktop 0.594.0: Advanced Settings that do something

Twenty-five more rows of Settings > Advanced Settings and three of System Settings work. They were shown before with the values of the originals, but could not be changed. Most hold for Java and Database mode alike and start with the value that IntelliJ IDEA 2026.3 and DataGrip 2026.3 start with, so a few things look or act differently from 0.593.0 without anything being changed: they are marked with *.

## Editor

| Row | What it does |
| --- | --- |
| Don't copy/cut the current line when invoking the Copy or Cut action with no selection | Copy and Cut do nothing without a selection. |
| When pasting a line copied with no selection | The line goes above the line of the caret, to the caret, or, with Trim if pasted middle line, to the caret without the spaces around it. |
| Render special characters using their Unicode name abbreviations * | A sign that cannot be seen shows its short name in a small box, such as `ZWSP`, `NBSP` or `ESC`. The caret passes it as one sign. |
| Show zoom indicator * | When the font size of an editor changes, a box says it for a moment: `Font size: 14pt`, with Reset to 13pt and a button to the settings. It stays while the pointer is on it. |
| Tab character rendering * | Where whitespace is shown, a tab is a line as wide as the tab, an arrow or a chevron. |
| Line number's font delta * | The line numbers are one point smaller than the text. |
| Force soft wrap in documents with lines longer than * | A file with a line of more than 100,000 characters opens with wrapped lines, and a banner says so. Hide notification takes the banner away for this file, Don't show again for all. |
| Select whitespace characters with 'Extend Selection' | Without it, Ctrl+W leaves out the spaces around what it selects. |
| Move caret down after Comment with Line Comment action * | Without a selection the caret goes to the next line, so pressing Ctrl+/ again comments that one. |

## Tabs and windows

| Row | What it does |
| --- | --- |
| When navigating to a file, prefer selecting existing tab in inactive split pane * | A file that is open in another pane is shown there. |
| Open declaration source in the same tab | Going to a declaration puts its file in the place of the tab in front, unless that tab has unsaved changes or is pinned, or the file is open already. |
| Open declaration source called from a detached window in the main IDE window | The declaration opens in the main window. |
| Perform 'Maximize Editor' / 'Normalize Splits' with double-click on editor tab | With several panes, a double-click on a tab makes its pane as large as it can be, and another one takes that back. If hiding the tool windows with a double-click is on too, both happen. |
| Equalize proportions in nested splits | All panes get the same size when another one is added. Without it a split halves the pane it was made from. * |
| Always show tool window header icons | The icons of a header stay while the window is not in use. |
| Cyclic scrolling in lists and trees * | Up on the first row goes to the last one, and Down on the last row to the first one. |
| Use native file chooser dialog on Windows/macOS | Without it, files are chosen in a list inside Rocketbrain. |
| Open README.md if there are no open files on the first project startup * | Only when the project was never open in Rocketbrain before. |

## Project

- **Move focus to editor when Enter is pressed**: without it Enter opens the file and the focus stays in Project.
- **When collapsing a node, also collapse all expanded nodes under it** *: a folder that is opened again shows its folders closed.
- **Enable Scratches and Consoles in the Project view**: without it Project does not list them, and the row in its options goes away. The Scratches view itself stays.

## Terminal

- **Terminal scrollback buffer size** * is 5000 lines.
- **Typeahead** * and **Typeahead latency threshold** show what is typed at once where the shell takes longer than so many milliseconds to answer.
- **Send Esc+CR on Shift+Enter** * lets programs in the terminal tell Shift+Enter from Enter. In PowerShell the key goes on making a new line without running anything, as before.

## System Settings

- **Save files if the IDE is idle for** so many seconds. Pressing a key or moving the pointer starts the time anew.
- **Default project directory** in Database mode is chosen first in Open and New Project. Java mode has its own already.

## Where Rocketbrain differs

- Joiners inside words and pictures (U+200C and U+200D) get no box.
- The number of characters after which lines wrap is asked for when a file is first shown. Typing a long line later changes nothing, and a changed number counts for files that are opened afterwards.
- With wrapped lines the caret goes below the whole line after a line comment.
- The two rows about declarations hold for what the editor opens with Ctrl+B, Ctrl+click and F4. Places in tool windows open as before.
- These rows stay grey: Don't select the copied line after it is pasted, Undo for the caret alone, the margins of Distraction Free mode, the floating toolbar, the font size of Project, pinned tabs, and moving the pointer to buttons. Saving a copy before writing a file and reading changes made by other programs are always on.

## Not observed in the original

Copying and pasting were not tried, because the clipboard is shared with the person at the computer. What the three ways of pasting do is taken from their names; in particular, Trim if pasted middle line is read as: where there is text before the caret, the line goes to the caret without the spaces around it, and otherwise above. The declaration rows, Cyclic scrolling and the idle time were not tried either.

## Tests

- `test/editor-extras.test.js`: the rows of the editor in the real editor of Code OSS.
- `test/desktop-advanced-settings.test.js`: what each row stores, declarations, README.md, the idle time, closed rows of Project, the double-click and the banner.
- `test/project-window.test.js`, `test/datagrip-projects-vscode.test.js`, `test/disk-news.test.js`, `test/desktop-keyboard-defaults.test.js`: Enter, scratches, the default directory, lists that go round and Shift+Enter.

## Installed build

This version is published together with 0.597.0. In the isolated installation of the [Windows x64 build 53267265770](https://github.com/Fenrindale/Rocketbrain/actions/runs/53267265770), with the real Java engine, **31 checks** passed: the first start of a project, signs that cannot be seen, the font size, long lines, the caret after Ctrl+/, where a declaration opens, the keys and folders of Project, saving after a while without work, and the default project directory of Database mode.
