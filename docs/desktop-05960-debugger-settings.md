# Desktop 0.596.0: Step Into asks for the call, HotSwap, and the rest of the debugger settings

Thirteen more settings of Settings > Build, Execution, Deployment > Debugger work. They start with the value that IntelliJ IDEA 2026.3 starts with. What acts differently from 0.595.0 without anything being changed is marked with *.

## Step Into *

With **Always do smart step into**, which is on, F7 in a line with more than one call marks the names of the calls in the text. The first one is chosen.

| Key | What it does |
| --- | --- |
| Right, Tab / Left, Shift+Tab | The next call and the one before. The last one is followed by the first. |
| Up, Down | The call in the line above or below, when the expression goes over several lines. |
| F7, Enter, or a click on a call | Goes into that call. |
| Escape | Nothing happens. The program stays where it is. |

Back in the line after a call, F7 offers only what has not run yet. With a single call left it goes there without asking. Without the setting, F7 is the plain Step Into. Smart Step Into (Shift+F7) always marks the calls.

- **Skip class loaders** *, which is on, goes past the methods of class loaders that belong to the program itself.
- **Skip simple getters** goes past methods that only return a field, also those that Lombok or a record makes. In `join(shelf.getName(), total(3))` Step Into then stops in `total`. A call that was chosen is always entered.
- **Hide stack frames using stepping filters** * leaves the frames of the classes that stepping goes past out of the frame list, as those of libraries. Show Frames from Libraries brings them back.

## HotSwap

- **Suggest HotSwap in the editor when code is modified** *: while a Java program is debugged and its code has changed, a bar at the top right of the Java editors says `Code changed:`. Its button reloads the changed classes, and the cross hides it until the next change. While a build runs, the button turns.
- **Build project before reloading classes**: without it the classes are reloaded as they are.
- **Reload classes after compilation** (Always, Never, Ask) *: after Build Project, Build Module or Recompile, a window asks whether to reload the changed classes. Do not show this dialog in the future turns the answer into Always or Never. Nothing is asked when the build wrote no class.
- Run > Debugging Actions > Reload Changed Classes saves the files first, and works while the program runs. Before, the program had to be paused.

The program takes only changes within methods. When it refuses, a message says so, and the program goes on with the code it had.

## Breakpoints

- A mark can be dragged to another line, and the breakpoint keeps its condition and its other options *. With Ctrl a copy goes there. A line that has a breakpoint already takes no second one.
- **Remove breakpoint**: with `Click with left mouse button` a click removes it, as before, and the middle button turns it off and on *. With `Drag to the editor or click with middle mouse button` a click turns it off and on, and the middle button or dragging it into the text removes it.

## Values

- **Show values inline** says whether the values of a paused program stand beside the code, and takes them away. Until now the box was empty and changed nothing of them. It is the same choice as Debugger Settings > Show Variable Values in Editor in the menu of the Debug window.
- **Show value tooltip on code selection**: the value of an expression shows as soon as it is selected while the program is paused. It is evaluated, so its methods run.
- **Enable auto expressions in Variables view**: without it, only the variables are listed and not the fields and calls near the current line.
- **Show type for strings**: `{String} "oak"` in place of `"oak"`.
- **Autoscroll to new local variables** *: a variable that a step has added is scrolled into view.
- **Kill the debug process immediately**: Stop ends the program without its shutdown hooks.

Remove breakpoint, auto expressions, the values beside the code and the tooltip on selection hold in Database mode too, as in DataGrip.

## Where Rocketbrain differs

- Strings have no number after their type, because the Java engine does not give one.
- Classes that Gradle compiles are not offered after a build. The bar and Reload Changed Classes build with the Java engine and work in Gradle projects too.
- For a program that was attached to, Rocketbrain does not know its class folders, so after each build it asks even if nothing changed.
- Simple getters are found in the source. One without source is entered.
- These stay grey: Shared memory, the alternative source switcher, the memory and coroutine agents, Async Stack Traces, the predictions of data flow analysis, the warning that the JVM will hang, `finally` blocks on Drop Frame, Resume only the current thread, Auto populate Throwable, and the rows of Kotlin and Groovy.

## Not observed in the original

The marks of the calls, their keys, the calls that are left after Step Out, the bar, the window after a build and the tooltip on selection were watched in IntelliJ IDEA 2026.3. Not watched: dragging marks and the middle button, a click while the calls are marked, Up and Down, Skip simple getters, Skip class loaders, Show type for strings, and Kill the debug process immediately. They follow the names and the help of their settings.

## Tests

- `test/debug-step-into-engine.test.js`: getters, class loaders, chosen calls, new classes for a running program and the sudden end, with the real Java engine.
- `test/debug-step-into.test.js`, `test/java-hot-swap.test.js`, `test/debug-views.test.js`, `test/java-debug-console.test.js`: the same rules without a program.
- `test/desktop-debug-editor.test.js`: the marks and the bar in the real editor of Code OSS.
- `test/desktop-debug-window.test.js`, `test/desktop-recorded-pages.test.js`: dragging, the question after a build, the frame list, the variables and the settings pages.

## Installed build

This version is published together with 0.597.0. In the isolated installation of the [Windows x64 build 53267265770](https://github.com/Fenrindale/Rocketbrain/actions/runs/53267265770), with the real Java engine and a running program, **38 checks** passed: the choice of the call to step into, the values beside the code, a breakpoint that is dragged, turned off and removed, and classes that are reloaded from the bar of the editor and after a build.
