# Run Anything pointer modifiers: source scope

2026-12-05. [IntelliJ IDEA 2026.3 Run Anything](https://www.jetbrains.com/help/idea/2026.3/running-anything.html) describes holding Shift while selecting a run configuration to debug, holding Shift while selecting a named HTTP request to choose its environment, and holding Alt while selecting a command to use the current file directory.

The Rocketbrain central popup already forwarded Shift+Enter and Alt+Enter, but its suggestion click handler always sent both modifiers as false. A Shift+click on a configuration therefore ran it normally; a Shift+click on an HTTP request sent it without asking for an environment. The click handler now passes the pointer event's Shift and Alt state through the same guarded selection path as the keyboard. Shift on a build task leaves the popup open without running it.

`node scripts/build.js` passed. `node --test test/desktop-workbench.test.js` passed 302/302, including the new mouse modifier cases. `node --test test/java-workbench.test.js` passed 34/34, including the existing dispatch and HTTP environment cases. This is source and test evidence only. The original IntelliJ popup and the installed Rocketbrain popup have not been compared with the same pointer inputs, so `P0-SCREEN-035` remains unaccepted.
