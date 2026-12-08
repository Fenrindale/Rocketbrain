# Java test results: source round

Reference: [IntelliJ IDEA 2026.3 Explore test results](https://www.jetbrains.com/help/idea/viewing-and-exploring-test-results.html), [Run tests](https://www.jetbrains.com/help/idea/performing-tests.html), [Run tool window](https://www.jetbrains.com/help/idea/run-tool-window.html).

## Source flow

The existing JUnit/TestNG runner records each execution under a separate run ID. The `rocketbrain.java.testResults` webview renders a result tree on the left and failure details plus console output on the right. It includes passed/ignored filters, declaration/name/duration sorting, suites-first, F4 or double-click source navigation, Rerun and Rerun Failed. Starting a Java test run asks the workbench to reveal the view. Rerun actions use the selected run's exact native test IDs and reject stale discovery or a changed test identity. Source navigation accepts only files in the current workspace.

The toolbar now exposes Test History, Debug for a selected test, View assertEquals Difference for a failed test with expected/actual values, and Scroll to Running Test. The same Debug and Difference actions appear on a test row's context menu. More contains Track Running Test, on by default. The result model records the latest active test ID even when tests overlap; a manual tree selection stays selected during execution until Scroll to Running Test is pressed. When a run completes without manual selection, the first failed test is selected. The History list shows the run title and start time, and selecting a past run keeps its tree and output separate from newer runs. A new test run switches to its own result session.

The comparison opens the workbench diff viewer with read-only virtual expected and actual documents. It uses a bounded, opaque URI token and the selected result's stored text; values are never placed in the URI. Debug uses the selected result's native test ID, then checks it against current discovery and the original class, method, project and source URI before requesting the Java debug test profile.

The runner still publishes the same native VS Code Testing API results and coverage. Result sessions are in memory for the current app session, limited to ten runs, 15,000 nodes per run, 6,000 rendered nodes and 256 KiB of console text. The result pane keeps the last 16 KiB of a failure stack. These limits are displayed when the visible tree is truncated.

## Application integration

`src/extension.js` calls `registerIndependentJavaTools(...)` for the standalone app. That module registers Java testing and then calls `registerTestResultsView(vscode, testing)`; both registrations are disposed with the extension. `package.json` contributes webview view ID `rocketbrain.java.testResults` in the Java Run panel and command `rocketbrain.java.testing.showResults`. The desktop Run button and View > Tool Windows > Run open the container; a test run can select its result tab.

## Limits and validation

The current tree is a bounded source implementation. Console output is run-wide unless a runner event attributes output to a test. The Diff Viewer opens only when the runner provides expected/actual text; it does not infer missing values from an exception message. The history in this result surface is in memory, while the separate optional saved Java test history command has its own storage and controls. Test result import/export, automatic test rerun and the other Test Runner Settings options are still absent. A dynamically discovered invocation omitted from a later discovery must be refreshed before it can be rerun or debugged from this view. The exact IntelliJ layout and the Rocketbrain installed UI have not been clicked side by side.

`node --test test/java-test-results-model.test.js test/java-test-results-view.test.js test/java-test-results-client.test.js test/java-testing-vscode.test.js` covers session separation, failed TestNG invocations, output bounds, active test selection across overlapping execution, webview clicks and message IDs, exact Debug identity checks, diff content, trust checks, workspace navigation and runner publication. The desktop package and real JUnit/TestNG installed UI remain to be verified.
