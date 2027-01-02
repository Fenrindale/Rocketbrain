# Desktop 0.602.0: tool windows apart from the main window

Every tool window can leave the main window or float over it, the Maven window has the rows and options of IntelliJ IDEA 2026.3, and a few smaller places of the tool windows follow the originals. What acts differently from 0.601.0 without anything being changed is marked with *.

## View Mode

- **Options > View Mode** of every tool window has Dock Pinned, Dock Unpinned, Undock, Float and Window. So far only Project, Database Explorer, Run and Results had some of them.
- **Undock** lays the window over the editor at its side. It hides when the focus goes to the editor or to another tool window. **Resize** keeps working for it.
- **Float** is a window without a frame of the system that stays above the main window, and **Window** is a window of the system with the title `<tool window> - <project>`. Both begin in the middle of the main window with the size they had, have a **Dock** button in the header and stay open while you work elsewhere.
- The modes, places and sizes are kept for each project, and are part of the layouts under Window > Layouts.
- At one side only one undocked window is open at a time.

## The bar and the headers

- **Remove from Sidebar** takes the button of a tool window away. Opening the window again through the menu, its shortcut or a command that shows something in it brings the button back, and the restoring of a layout does so too.
- **Group Tabs** shows the tabs of a tool window as one name with a list. A click on the name opens the list also when its tab is chosen.
- **Help** in Options and in the menus of headers opens the page about this tool window on jetbrains.com in your browser.
- In DataGrip mode every window of More Tool Windows can be pinned to the bar.
- View Mode, Resize and Move to of **Window > Active Tool Window** are submenus only while a tool window has the focus *. Otherwise each is one row that is off.

## Maven

- Modules stand below the project that names them *. Projects have the `name` of their POM, plugins the short name of their goals, such as `compiler`, with the coordinates beside it *.
- Lifecycle shows nine phases *. **Options** has Group Modules, Show Ignored Projects, Show Basic Phases Only, Always Show ArtifactId and Show project version next to name. Without Basic Phases Only all phases of Maven are there.
- **Ignore Projects** and **Unignore Projects** in the menu of a project: an ignored project is gray, and Sync All Projects and Sync Changes leave it out. A module that is not ignored stays when the project above it is ignored and hidden. The Java engine keeps reading an ignored project, so its classes are still found.

## TODO, Database Explorer and the project icon

- The preview of TODO is an editor beside the list *. Code can be read there with its colors, and the line between the two can be drawn. Its place is kept.
- **View Options** of Database Explorer has Generated Objects and Virtual Objects, both on at first. Without Generated Objects `sqlite_master` of SQLite goes, and in Oracle the logs and the tables behind materialized views. The number of the folder still counts them, as in DataGrip.
- The button of the project in the main toolbar shows its letters or its picture *. Its menu has **Change Project Color** with nine colors by name and `Custom Color…`, **Set Custom Project Icon…** and **Show Project Gradient**, which colors the left part of the toolbar and is on at first *.

## Smaller changes

- **File System Sync** in the widgets of the status bar turns while Reload All from Disk reads the files of the project. It is hidden until you turn it on.
- **Duplicate** in the menu of an editor tab copies the file.
- Rows of the list for a new object that can do nothing at the chosen place are not shown *. The New button of the toolbar keeps what Rocketbrain cannot do as rows that are off.
- **Create a New Folder** in that list, and Folder of the New button, work for a data source and the rows below it too *: the folder stands beside the data source.
- Ctrl+Shift+C and Ctrl+Shift+V in the terminal, Ctrl, Alt and Ctrl+Alt with the arrows in lists of choices, and Ctrl+Enter in the rename field and the list of code actions are gone *. They were keys of Code OSS that the originals do not have.

## Where Rocketbrain differs

- Move to and Resize are off for a window that floats or is a window of the system.
- The colors of the project icon have the names of the original and tones of Rocketbrain.
- Single-Object Levels of View Options stays off: it leaves out the row of a single database, and the tree of Rocketbrain has no row for a database yet.
- Language Services and Encoding in the widgets of the status bar are off.
- Project Errors shows the errors of all files that the Java engine reads. IntelliJ IDEA 2026.3 analyzes a whole project for Java only, too, with a plugin that is off at first; without it, the tab holds the results of the last build.

## Not observed in the original

- What becomes of a floating window when the main window is minimized or the app starts again, and of an undocked one after a start.
- The menu of a goal in the Maven window, whether the original keeps a module in the window when the project above it is hidden, the two widgets that are off, and the place of Duplicate in the menu of an editor tab.

Maven, View Mode, Group Tabs and the menu of the status bar were watched in IntelliJ IDEA 2026.3 with a small project. The New popups, Generated Objects of SQLite and Window > Active Tool Window were watched in DataGrip 2026.3. Generated Objects of Oracle follows the help pages, and where New > Folder puts a folder for a data source was not pressed there. The clipboard was not used.

## Tests

## Installed build

In the isolated installation of the [Windows x64 build 53319867286](https://github.com/Fenrindale/Rocketbrain/actions/runs/53319867286), with the Maven of this computer and without a network, **39 checks** passed: Undock, Float and Window, Remove from Sidebar, the Maven window with its options, the preview of TODO, and the sign of the project.

With 0.598.0 to 0.601.0, which are published together with it, that is **145 checks**, all of this build.

The main menus keep the order, names and shortcuts of 0.597.0, with three differences that are meant: View Mode, Move to and Resize of Window > Active Tool Window are single rows that are off while no tool window has the focus, File System Sync of the status bar widgets can be turned on, and in Database Jump to Query Console… and Browse Query History are there only in an editor with a data source: 426 enabled and 89 disabled rows for Java, 255 and 57 for Database. **Convert Java to Kotlin** could not be reached on the screen and is counted as disabled.
