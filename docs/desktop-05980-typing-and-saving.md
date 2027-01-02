# Desktop 0.598.0: Smart Keys, pasting, Actions on Save, and bookmarks for the open tabs

Settings of Editor > General > Smart Keys and Tools > Actions on Save that were grey now work, with the values that IntelliJ IDEA and DataGrip 2026.3 start with. What acts differently from 0.597.0 without anything being changed is marked with *.

## Words and carets

- **Use "CamelHumps" words** (off): Ctrl with the arrows, with Shift too, and Ctrl+Backspace and Ctrl+Delete stop at the parts of a name. `totalOfRows` has three parts, `XMLReader` has two and `MAX_ROWS` has two. Letters and digits belong together, as in `row2`.
- Extend Selection (Ctrl+W) takes the part around the caret first, then the whole name. With CamelHumps off it starts with the whole name *.
- **Honor "CamelHumps" words settings when selecting on double click** (on): with CamelHumps on, a double click takes the part that was clicked.
- **Home moves caret to first non-whitespace character** (on): without it, Home goes to the start of the line at once.
- **Add multiple carets on double Ctrl with arrow keys** (on) can be turned off.

## Pasting

**Reformat on paste** decides what becomes of Java and SQL code that is pasted. It is one step with the paste, so one Undo takes both back.

| Choice | What it does |
| --- | --- |
| None | The text stays as it was copied. |
| Indent block | The first line goes where its code belongs, and the others move with it. |
| Indent each line * | Every pasted line gets the indentation of Reformat Code. This is the choice at the start. |
| Reformat block | The pasted code is laid out as Reformat Code does it. This one also works in other files that can be reformatted, such as JSON. |

Lines inside a text block or a long string keep their blanks. Java needs the Java engine for the last two; without it the block is moved as a whole.

If `editor.formatOnPaste` is on in your settings, Rocketbrain turns it into Reformat block and removes it. Otherwise a paste would be laid out twice.

## Reformat Code

- Ctrl+Alt+L says at the caret how many lines it changed, or that no line had to change *.
- **Reformat again to remove custom line breaks** (off): a second Ctrl+Alt+L on the same text leaves out the line breaks that are not needed, in Java and SQL. It still counts as the second time when only the caret has moved.
- **Code cleanup** in the Reformat File window (Ctrl+Alt+Shift+L) can be ticked for Java files. It works on the selection or on the whole file.

## Actions on Save

- **Reformat code** and **Optimize imports** take a list of file types. The link says `All file types`, `Files: Java, 1 more` or `Select file types`.
- **Run code cleanup** makes the fixes of the cleanup inspections when a Java file is saved. Its list chooses the inspection profile; Project Profile is the one of the project.
- **Build project** is the same switch as Build project automatically on the page Compiler.
- The links Configure inspections… and Compiler settings… open their pages.

## Bookmarks and clicks

- **Bookmark Open Tabs…** in the menu of a tab asks for the name of a new list and puts a bookmark for every open file into it. Create Bookmark List… uses the same window. A new list stands first and can become the default list.
- **Alt with the middle button** on a name shows Quick Documentation *. The shortcut stands in Settings > Keymap and can be taken away there.
- **Alt with a double click** on a file in the Project or Files window opens it in the right split *.
- A click on a name in the **breadcrumbs** goes to it *. The list of names still opens with the keyboard.
- **Manage colors** on the pages Breadcrumbs and Sticky Lines opens the color scheme at their colors.

## Where Rocketbrain differs

- Code cleanup makes the fixes of inspections only. Unused imports are left to Optimize imports.
- A file has one bookmark. When it has one already, Bookmark Open Tabs… moves it to the new list.
- The lists of file types hold what Rocketbrain can lay out, not every type of the original.

## Not observed in the original

- Pasting: the clipboard of the computer was not touched for a comparison, so the four choices follow the names and the help of the setting.
- Whether Bookmark Open Tabs… takes the tabs of every split, and what it offers when `New List` exists already. Rocketbrain takes all of them and offers `New List (1)`.
- Alt with the middle button is known from the keymap of the original only.

CamelHumps, Ctrl+W, double clicks, Home, the second Reformat Code, the lists of Actions on Save, the window for a bookmark list and Alt with a double click were watched in IntelliJ IDEA 2026.3.

## Tests

- `test/smart-words-and-paste.test.js`: words, clicks and pasting in the real editor of Code OSS. `test/desktop-reindent-lines.test.js`: the layout of pasted lines.
- `test/desktop-save-actions.test.js`, `test/desktop-workbench-actions-on-save.test.js`: the lists, the profile and Build project, and what Code OSS does for a language that is left out.
- `test/java-live-inspections.test.js`, `test/inspect-code.test.js`: the cleanup, with the real Java engine too.
- `test/desktop-bookmark-list.test.js`, `test/desktop-bookmarks.test.js`: the window and the lists.
- `test/edit-keys.test.js`, `test/desktop-keymap-page.test.js`, `test/editor-breadcrumbs.test.js`, `test/desktop-workbench-sticky-lines.test.js`: the clicks and the color links.

## Installed build

This version is published together with 0.602.0. In the isolated installation of the [Windows x64 build 53319867286](https://github.com/Fenrindale/Rocketbrain/actions/runs/53319867286), with the real Java engine, **33 checks** passed: the parts of a name, pasted code with its indent and one Undo, what Reformat Code tells, Actions on Save with their file types, Bookmark Open Tabs…, and the clicks on a name, a file and the breadcrumbs.
