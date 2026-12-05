# IntelliJ Run Anything source route, 0.95

2026-12-05. This audit uses the public [IntelliJ IDEA 2026.3 Run Anything guide](https://www.jetbrains.com/help/idea/running-anything.html), the existing clean-room requirements ledger, and Rocketbrain source. Windows unlock had not been confirmed, so no new input was sent to IntelliJ IDEA or installed Rocketbrain. JetBrains binaries, code, and assets were not inspected.

| Route | Source result | Remaining comparison |
| --- | --- | --- |
| Double Ctrl and saved run/debug configurations | The existing Java command opens Code OSS Quick Pick; Shift accepts only a saved configuration for debugging. Maven and Gradle choices use the reviewed task catalog. | Original popup position, focus, keyboard selection and installed run/debug result remain unpaired. |
| `?` commands | Typing `?` now offers an explicit `List Commands` choice. Selecting it opens the host command palette after Run Anything closes. | The original keeps command suggestions in Run Anything, accepts a suggestion with Space, and delegates plugin commands. This host route is a partial substitute. |
| `open` recent projects | Typing `open` now offers an explicit Recent Projects choice, which opens the host recent-project picker. | Original in-popup project rows, name search, selection and window behavior remain unpaired. |
| Typed terminal command | Typing any other text offers an exact command row. Only selecting that row sends the string to a new terminal in the active file's workspace root, or the first root if there is no active file; typing alone and Escape do nothing. A workspace trust recheck blocks execution if trust was removed while the popup was open. | Original command parsing, tool-specific suggestions, module context, Alt current-file directory and top-right context chooser remain absent. |
| Applications, scripts and HTTP requests | Saved run configurations and reviewed build tasks remain available. | General application/script discovery and named HTTP request suggestions are absent. |

The changed Java Workbench source suite passed **31/31** tests. It checks the explicit command, recent-project and terminal routes, no execution on Escape, and rejection after a trust change. These are source behavior checks. Quick Pick still differs from the original Run Anything popup; this route is partial and has no paired installed UI acceptance.
