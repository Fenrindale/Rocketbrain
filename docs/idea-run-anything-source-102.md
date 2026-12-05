# IntelliJ Run Anything: working directory route

2026-12-05. The [IntelliJ IDEA 2026.3 Run Anything guide](https://www.jetbrains.com/help/idea/2026.3/running-anything.html) says that the popup has a working directory selector in its top-right corner. Holding Alt while running a command uses the current file's directory. The guide also describes double Ctrl, suggestions accepted with Space, `?` commands, recent projects, Shift debugging, applications, scripts, and named HTTP requests.

In Rocketbrain source, the Run Anything Quick Pick now has a top-right directory button. Selecting it replaces the rows with the current project and workspace directories in the same picker, then restores the typed input. Alt+Enter executes a selected terminal command from the current file's directory when that file belongs to the trusted workspace. A file outside the workspace falls back to the project directory. The selected working directory is used for terminal commands; saved run configurations and build tasks retain their own configured context.

The popup also loads the bounded list of named workspace `.http`/`.rest` requests from the existing HTTP client. Selecting one sends the exact reviewed request through that client. Shift+Enter opens its environment choice before sending; cancelling that choice sends nothing. [HTTP source contract](idea-run-anything-named-http-source-102.md).

`node --test test/java-workbench.test.js` passed 33/33 and `node --test test/desktop-keyboard-defaults.test.js` passed 22/22. These are source checks. The original popup geometry, its suggestion completion with Space, recent project rows, named HTTP request presentation, and installed key input still need paired original/Rocketbrain observations. The screen gate `P0-SCREEN-035` stays open.
