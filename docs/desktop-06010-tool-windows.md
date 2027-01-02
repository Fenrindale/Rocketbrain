# Desktop 0.601.0: the tool windows in detail

Structure, Problems, Hierarchy, Bookmarks, TODO, Notifications, Documentation and Terminal now have the rows and options that IntelliJ IDEA 2026.3 gives them. What acts differently from 0.600.0 without anything being changed is marked with *.

## Structure and File Structure (Java)

- Structure draws Java files itself *: fields with their type, methods with their parameters and result, the icon of the kind with marks for static and final, and beside it the visibility. Other languages keep the outline they had.
- **View Options**: Alphabetically, By Kind, By Visibility, and Anonymous Classes, Fields, Inherited, Lambdas, Non-public, Members by Defining Type and Properties. The list stays open after a choice. The choices are kept.
- **Inherited** shows the members of the types above in gray, `weight: int →Base`. **Members by Defining Type** puts them below the type they come from. **Properties** puts a field, its getter and its setter below one row.
- **Ctrl+F12** has the boxes `Inherited members` (Ctrl+F12), `Anonymous classes` (Ctrl+I) and `Lambdas` (Ctrl+L), and a gear with By Kind, By Visibility, Alphabetically and Narrow down on typing. The first Escape takes back what was typed, the next one closes the popup.

## Problems

- **Sort by Severity**, **Sort by Name** and **Group by Inspection** of View Options. Problems without an inspection, such as the errors of the compiler, stand before the groups.

## Hierarchy

- Rows show the package, the kind and the visibility. The menu of a row has Find Usages, Refactor, Analyze, Diagrams, Local History, Git and Open In.
- **Configure…** in the list of scopes opens the window **Scopes**.

## Bookmarks

- **Group Line Bookmarks by File**, **Ask Before Rewriting Mnemonic**, **Ask Before Deleting Multiple Bookmarks**, **Enable Preview Tab** and **Navigate with Single Click**. Several rows can be chosen and deleted together.
- Before a mnemonic goes to another place, or several bookmarks are deleted, Rocketbrain asks. `Don't ask again` turns the option off.
- The line that tells how to make a bookmark goes away with the first one. *

## TODO

- Current File, Scope Based and Current Changelist read all files of their scope. The limit of 20,000 rows remains. Scope Based has the scopes of Find in Files and a `…` button that opens Scopes.
- The menu of a row has Jump to Source, Expand All, Collapse All, Git and Local History.
- **Edit Pattern** of Settings > Editor > TODO: without `Use color scheme TODO default colors`, a pattern has its own Bold, Italic, Foreground, Background, Error stripe mark and Effects, in the editor and in the list.

## Notifications

- **Find…** (Ctrl+F) looks for a word in the notifications. **Clear All Notifications** and **Mark All Notifications as Read** are in the menu of the header.
- The bell has a point while there is an unread notification *. Opening the window does not count as reading: the points stay until it is closed or marked as read, as in the original.

## Documentation

- The tabs stand in the title of the window *, before Back and Forward. Their menu has Keep This Documentation, Close, Close Other and the two rows that choose a neighbor. Tabs without room are in Show Hidden Tabs.
- IntelliJ IDEA 2026.3 has no Jump to Source in this window, and F4 does nothing there. Rocketbrain is the same.

## Terminal

- **Split Right**, **Split Down**, **Split and Move Right**, **Split and Move Down**, **Unsplit** and **Close Other Tabs** in the menu of a tab. The rows that need a second tab or a split are there only then.
- A double click on a tab asks for another name of its session. The tab keeps the name when the folder of the shell changes. * The middle button ends a session, and a tab can be drawn to another place.
- **Alt+Shift+Enter** opens the session as a tab of the editor.

## Database Explorer

- **Autoscroll from Editor** in the Options of the window, off at first. The tree keeps the row of what is in front chosen: the table of a data tab or a definition, and for a console its data source. A table name at the caret of a console comes first. The keys stay in the editor, and an SQL file without a data source changes nothing. While it is on, `Scroll from Editor` is not in the header.
- **Show Query Console Toolbar**, on at first. Off, consoles and SQL files have no toolbar, and the breadcrumbs stand there. Data tabs and definitions keep theirs. The row is in the menu while an editor of a database is in front.
- **Hide Schemas** in the Tools of a schema takes the chosen schemas out of the tree without a question. The data and the definitions of their tables are closed, consoles stay. Data with changes that were not submitted stays open. The way back is Manage Shown Schemas.
- The last schema can be hidden too. The data source then has the row `No schemas selected`, and a press on it opens Manage Shown Schemas.
- A schema that a rule shows, such as `Default schema` or `All schemas`, stays. The original does nothing there without a word; Rocketbrain says so in the status bar.

## All tool windows

- NumPad * opens two levels of a folder that was never opened *, as in IntelliJ IDEA. In DataGrip mode it opens one.
- Ctrl+Tab chooses the file before this one also when a tool window has the focus *.
- The button of Find leaves the bar when its last tab is closed *. Find opens over a third of the window when only a line was left for the lower tool windows.
- Database at the right of IntelliJ IDEA mode has its buttons in a row below the title *.
- Keys of Code OSS that the originals do not have are gone from the trees *: Ctrl+Left and Ctrl+Shift+Up (collapse all), Ctrl+Shift+Enter, Alt+Up, Alt+Down and Alt+Home. Ctrl+NumPad - still collapses all.

## Where Rocketbrain differs

- A split of the terminal stays inside its tab, and all its panes stand side by side or one below the other. The original opens a second row with tabs of its own. After a restart the panes stand side by side again.
- Terminal Engine is off: Rocketbrain has one terminal engine.
- Project and Libraries of TODO reads the files of the project only.
- A bookmark that loses its mnemonic to another one goes away, as before. Whether it stays in the original was not seen.
- The TODO scopes of DataGrip for data sources are off.

## Not observed in the original

- The middle button and drawing of terminal tabs, the order of three changelists, the Switcher without Project on the bar, Resize of the main menu, and the results of DataGrip's TODO scopes for data sources.

Everything else above was watched in IntelliJ IDEA 2026.3 with a small project. The clipboard was not used.

## Tests

## Installed build

This version is published together with 0.602.0. In the isolated installation of the [Windows x64 build 53319867286](https://github.com/Fenrindale/Rocketbrain/actions/runs/53319867286), with the real Java engine, **31 checks** passed: Structure and `Ctrl+F12`, Type Hierarchy and its menu, the groups of Problems, TODO, the groups of Bookmarks, the search and the bell of Notifications, and the tabs of Terminal.
