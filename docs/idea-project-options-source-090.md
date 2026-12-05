# Project tool-window Options: source pass 090

## Evidence and boundary

The saved clean-room observation of IntelliJ IDEA 2026.3 records the Project header Options top-level order as `Behavior`, `Appearance`, `Sort By`, `Edit Scopes`, `Speed Search`, `Group Tabs`, `View Mode`, `Move to`, `Resize`, `Remove from Sidebar`, `Help` ([local observation](idea-view-settings-cli-followup-20261203.md), Craft event `ev_17e123af2a41c87f3ca4977d1884ce9436674f7467252689db731b9049b71863`). The observer did not activate Edit Scopes, Speed Search, Resize, Remove from Sidebar, or Help. The original screenshot is not currently available in the worktree, so the saved row transcription is the direct local evidence.

The current [IntelliJ Project tool-window documentation](https://www.jetbrains.com/help/idea/project-tool-window.html) describes those commands. It says Edit Scopes is available in scope views and opens a scope editor; Speed Search finds tree items; Resize offers directional stretching except in floating mode; Remove from Sidebar hides the window and its button and quick-access item, while View > Tool Windows > Project or `Alt+1` restores them; Help opens the online Project reference. The documentation also lists Hide, which was absent from the saved installed top-level transcription. This pass follows the installed transcription for Project menu placement and leaves the existing `Shift+Escape` hide action intact.

## Implemented in this source pass

| Row | Current route | Source verification |
| --- | --- | --- |
| Speed Search | Focus Project, then invoke Code OSS `list.find` on the tree | Command order test; installed finder widget still unobserved |
| Resize | Directional submenu calls `layout.resizePart` on the Project dock, independent of editor focus; disabled in detached modes | Docked left resize event test; original child labels and detached presentation still unobserved |
| Remove from Sidebar | Close Project, hide its rail button, remove it from the More Tools and editor/tool switcher lists, persist removal; View > Tool Windows > Project and `Alt+1` restore it | Source tests for close, rail, More Tools, restart, and both restore routes |
| Help | Invoke `vscode.open` with the official Project reference URL | Command dispatch test; resulting browser UI still unobserved |

The implemented Project menu has **10 of the 11 observed top-level rows** in the observed relative order. This is source-level coverage, not installed equivalence.

## Open gap

`Edit Scopes` is not rendered. Rocketbrain exposes the predefined Project Files and Open Files views, but it has no user-defined scope model, persistence, editor, or tree filtering. A row that opens unrelated Settings or does nothing would misrepresent this command. The next implementation needs a scope definition model and a real editor, tree filtering against saved scopes, a scope view picker, cancellation and persistence checks, then observation of the original dialog and installed Rocketbrain flow.

Original IntelliJ and Rocketbrain installed input was unavailable during this pass. The saved observation did not show the Resize child rows, their exact labels or enablement, the Speed Search widget, the removal/restoration flow, or the Help destination after click. The directional submenu and documented routes are implementation inferences from the official contract; they need later original/installed comparison.
