# Quick Find Usages source round

Reference: [IntelliJ IDEA 2026.3 Search for usages](https://www.jetbrains.com/help/idea/2026.3/find-highlight-usages.html) and [Find tool window](https://www.jetbrains.com/help/idea/2026.3/find-tool-window.html).

## Interaction contract

| Entry | Expected result | Source implementation |
| --- | --- | --- |
| Alt+F7 | Search results remain in the bottom Find tool window. | Existing `rocketbrain.java.findUsages` and result sessions. |
| Ctrl+Alt+F7 | Show a separate quick usage list with scope, count, filters, and source rows. | `rocketbrain.java.showUsagesPopup` opens a VS Code Quick Pick backed by the same Java/Kotlin/Spring search and verified report. |
| Ctrl+Alt+F7 while the popup is open | Return to the default Project Files search scope. | Popup presence context allows the second key press; the existing query is rerun in its containing workspace folder. |
| Select a usage | Open the exact source range. | Reuses the report-bound `reveal` function, which rechecks the source file, provider identity, and range before navigation. |
| More | Show another 100 results. | Adds 100 rows from the collected report on each selection. |
| Escape or superseding search | Cancel the active search and discard late results. | Cancellation token and popup generation checks. |
| Show all results in Find | Continue in the persistent result tree. | Sends the same verified report and query to `resultsView.present`. |

## Current limits

The source search currently retains at most 250 unique usage locations, so paging stops after the collected report is exhausted. The `Project Files` scope maps to the containing workspace folder; the implementation also exposes Current File and Open Workspace. Java/Kotlin references depend on the configured language providers, while Spring XML and configuration matches use the existing source analysis.

VS Code Quick Pick is anchored to the workbench and cannot reproduce IntelliJ IDEA's movable separate window. The desktop keyboard dispatch now routes IntelliJ Java/Kotlin `Ctrl+Alt+F7` and repeated presses to this command while retaining native references for other contexts. The command is contributed in the desktop extension manifest. The original IntelliJ IDEA and installed Rocketbrain were not clicked for this round; the evidence here is source and automated tests only.

## Focused verification

`node --test test/java-usage-popup.test.js test/java-usage-results-view.test.js test/java-usage-search.test.js test/java-symbol-navigation.test.js`

The popup tests cover paging, exact selection, repeated shortcut semantics, filtering, transfer to the persistent Find view, scope cancellation, Escape, late results, and failed search dismissal. The usage search integration test opens a Spring XML usage through the popup. Tests with a real JDT, Kotlin, or Spring runtime remain conditional on the configured runtime fixtures.
