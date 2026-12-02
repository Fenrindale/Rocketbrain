# Java test results: source round

Reference: [IntelliJ IDEA 2026.3 Explore test results](https://www.jetbrains.com/help/idea/viewing-and-exploring-test-results.html), [Run tests](https://www.jetbrains.com/help/idea/performing-tests.html), [Run tool window](https://www.jetbrains.com/help/idea/run-tool-window.html).

## Source flow

The existing JUnit/TestNG runner now records each execution under a separate run ID. The new `rocketbrain.java.testResults` webview renders a result tree on the left and failure details plus console output on the right. It includes passed/ignored filters, declaration/name/duration sorting, suites-first, F4 or double-click source navigation, Rerun and Rerun Failed. Starting a Java test run asks the workbench to reveal the view. Rerun actions use the selected run's exact native test IDs and reject stale discovery or a changed test identity. Source navigation accepts only files in the current workspace.

The runner still publishes the same native VS Code Testing API results and coverage. Result sessions are in memory for the current app session, limited to eight runs, 15,000 nodes per run, 6,000 rendered nodes and 256 KiB of console text. The result pane keeps the last 16 KiB of a failure stack. These limits are displayed when the visible tree is truncated.

## Application integration

`src/extension.js` registers `registerTestResultsView(vscode, javaTesting)` immediately after `registerJavaTesting(...)` for the standalone app and disposes it with the extension. `package.json` contributes webview view ID `rocketbrain.java.testResults` in the Java Run panel and command `rocketbrain.java.testing.showResults`. The desktop Run button and View > Tool Windows > Run open the container; a test run can select its result tab.

## Limits and validation

The current tree is a bounded source implementation. It does not yet provide per-test console streaming, assertion diff editor, test result import/export, automatic test rerun or every Test Runner Settings option. It uses the source run's test IDs; a dynamically discovered invocation omitted from a later discovery must be refreshed before it can be rerun from this view. The exact IntelliJ layout and the Rocketbrain installed UI have not been clicked side by side.

`node --test test/java-test-results-model.test.js test/java-test-results-view.test.js test/java-testing-vscode.test.js` covers session separation, failed TestNG invocations, output bounds, split-view registration, rerun identity checks, workspace navigation and runner publication. The desktop package and real JUnit/TestNG installed UI remain to be verified.
