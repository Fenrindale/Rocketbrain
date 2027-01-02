# Desktop 0.591.0: problems beside their code, and run configurations of each mode

The Problems window shows the code of the chosen problem, a single click can open files, and Java and Database keep run configurations of their own. The behaviour was compared with IntelliJ IDEA 2026.3 and DataGrip 2026.3. What was not seen there is listed at the end.

## Problems

| In Options, or as a button | What it does |
| --- | --- |
| Open Editor Preview | An editor takes the right half of the window and shows the place of the chosen problem. It can be edited, and the text is that of the file. The line between the two can be moved. |
| Open Files with Single Click | A click or an arrow key moves the caret of the editor above to the problem. The list keeps the focus. |
| Enable Preview Tab | The same, but the file opens in the preview tab, which the next file takes over. |

- All three are off at first: a click or an arrow key then only chooses a problem. While Open Editor Preview is on, a click only changes the preview, and the other two rows are not in the menu. Enter or a double click opens the file above in every case.
- Open Editor Preview needs a chosen problem. It stays on for the project when Rocketbrain starts again, with the place of the line.
- **Project Errors** has Expand All and Collapse All and counts the errors of all files.
- An empty list says that the file or the project has no problems. In Java mode Project Errors also offers Build Project and Inspect Code.

## The preview tab

Enable Preview Tab in Problems, the same row in the options of Project, and Enable preview tab in Settings > Editor > General > Editor Tabs are one setting, `workbench.editor.enablePreview`.

- While it is on, a click in Project or Problems opens the file in one tab with a slanted name. The next click takes the tab over.
- Go to File, Enter, a double click and everything else open an ordinary tab, whether the setting is on or off.
- The preview tab stays one when it is chosen. It becomes an ordinary tab when the file is changed, or opened by Enter or a double click.
- In Project, Enable Preview Tab marks Open Files with Single Click and turns that row off, as long as it is on. What was chosen there before comes back afterwards.

## Run configurations of each mode

Java and Database no longer show each other's configurations, as two products would not.

- The Run/Debug Configurations window, the list in the toolbar and the Run menu have the Database Scripts in Database mode and all others in Java mode. Each mode remembers its chosen configuration.
- A Compound is shown where something is that it starts. An empty one is shown in both.
- The same name can be used once in each mode.
- A configuration that is opened by its name, such as from Search Everywhere, opens in either mode.

Nothing has to be converted. The files under `.run` and what was stored before are read as they are.

## Where Rocketbrain differs

- The errors of Project Errors are those the Java engine knows of all files. The original fills this tab when the project is built.
- While something is typed in the preview, the list does not move it. The list chooses its first row by itself when the problems change, and the preview does not follow that.
- Open Files in Preview Tab of the debugger acts on Jump to Source. The file at which the debugger stops opens in an ordinary tab.

## Not observed in the original

The buttons and the empty list of Problems in DataGrip, the preview when the row of another file is chosen, a click on the rows of consoles while the preview tab is on, and the tab of the file at which the debugger stops. Sort by Name and Group by Inspection were seen and are not there yet.

## Tests

- `test/desktop-problems-preview.test.js`: the preview, the single click, the buttons and the empty list in a real browser.
- `test/preview-tab.test.js`: which tabs of a group are kept.
- `test/project-window.test.js`: the shared setting and the click in Project.
- `test/run-configuration-store.test.js`, `test/java-run-widget.test.js` and `test/desktop-run-configurations.test.js`: the configurations of each mode.

## Installed build

This version is published together with 0.592.0. In the isolated installation of the [Windows x64 build 53216987705](https://github.com/Fenrindale/Rocketbrain/actions/runs/53216987705), with the real Java engine, **35 checks** passed: the editor beside the problems, the single click, the preview tab of Problems and Project, Project Errors, and the run configurations of each mode.
