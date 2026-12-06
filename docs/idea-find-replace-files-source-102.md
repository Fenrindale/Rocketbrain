# IDEA Find/Replace in Files: source delta

2026-12-05. Base `c565ca87`. Requirement `P0-SCREEN-036`. This is a source change, not an installed UI acceptance result.

The [IntelliJ IDEA 2026.3 guide](https://www.jetbrains.com/help/idea/2026.3/finding-and-replacing-text-in-project.html) describes `Ctrl+Shift+F` and `Ctrl+Shift+R`, selected text prefill, case/word/regex options, file masks, results in the dialog, and **Open in Find Window**. Its mask syntax includes `*`, `?`, commas, and whole-pattern `!` exclusion. The guide also describes module/directory/custom scopes, result tabs, multiline search, history, and replacement commands. A read-only Craft Anything CLI 0.6.1 query of the saved clean-room project found 21 evidence records but no Find/Replace in Files record; no original input is claimed here.

| Route | Source state after this change | Remaining gap |
| --- | --- | --- |
| Edit > Find and `Ctrl+Shift+F/R` in Java mode | Opens Find or Replace in Files dialog; DataGrip keeps its existing route | Original menu placement and installed key input unpaired |
| Search input | Selected single-line editor text prefill; case, words, regex; cancelable 100-line preview across file workspace roots | History, multiline search, comments filter, occurrence navigation, module/directory/custom scope |
| File mask | `*`, `?`, comma and `!` patterns converted to native search globs; invalid masks block search | Original mask chooser and exact mask error behavior |
| Results and replacement | Preview row opens source; Open in Find Window transfers search filters and replacement text to host Find panel for review | Dedicated IDEA Find tool window, new result tab, in-dialog replace/replace-all controls, result actions, saved options |

Focused source tests cover preview search arguments, mask transfer, result navigation, invalid-mask cancellation, replacement transfer, and both mode-specific key routes. The original IntelliJ and installed Rocketbrain have not received matched input in this round. The seven paired acceptance gates for `P0-SCREEN-036` remain **0/7** until the Windows session is available and the same fixture, input, dialog, error, result, and restart state are captured through Craft Anything CLI.
