# P0-SCREEN-031–046 source recheck

Date: 2026-12-06. This began as a read-only recheck of `docs/p0-source-gap-audit-20261202.json` against source commit `726eba1a` (`package.json` 0.280.0). The later 0.130 DataGrip file-search change and canonical-ledger integration are included in the 037 row and addendum below. **Original-product ↔ installed-Rocketbrain paired acceptance remains 0/16 screens** in this slice; source tests and a source-level dialog harness are not installed-app acceptance.

The ledger defines `present-bounded` as a working source path for the principal entry, surface, and result with an explicit scope limit. The status recommendations below use that definition; they do not mean visual or functional parity. `GA` means `sourceGateAudit`; every unlisted field/subfield should retain its existing wording until paired observation provides stronger evidence.

| Screen | Recommended `sourceStatus` | Stale ledger fields | Current source and test evidence | Paired acceptance |
| --- | --- | --- | --- | ---: |
| 031 IDEA settings import | `partial` → retain | None established | `desktop/workbench/rocketbrainTitlebar.ts` `installFirstRun`/`renderFirstRun`; `src/desktop-settings-import.js`; `test/desktop-workbench.test.js` 12357–12896; `test/desktop-settings-import.test.js` | 0 |
| 032 DataGrip settings import | `partial` → retain | None established | Shared first-run surface, project-scoped default Files/source state; `test/desktop-workbench.test.js` 12936–13012; `src/db/datagrip-projects-vscode.js` | 0 |
| 033 DataGrip project open | `partial` → retain | `currentSource.surface`, `GA.restart` | `src/db/datagrip-projects-vscode.js` `choosePlacement`/`openProjectUri`/`newProject`/`recentProjects`; `test/datagrip-projects-vscode.test.js` 136–238; `test/desktop-workbench.test.js` 875–900 | 0 |
| 034 DataGrip clone/mappings | `partial` → retain | None established | `desktop/workbench/rocketbrainTitlebar.ts` `openCloneRepository`; `src/db/datagrip-projects-vscode.js` `applyDirectoryMappings`; `test/datagrip-projects-vscode.test.js` 265–713 | 0 |
| 035 Run Anything | `partial` → `present-bounded` | `largestGap`, `nextTask`, `currentSource.surface/result`, `GA.enablement/surface/error/success/restart` | `desktop/workbench/rocketbrainTitlebar.ts` `openRunAnythingDialog` 12571–12787; `src/java/run-anything.js`; `test/desktop-workbench.test.js` 2938–3122 | 0 |
| 036 IDEA Find/Replace in Files | `partial` → `present-bounded` | `largestGap`, `nextTask`, `currentSource.entry/surface/result`, `GA.entry/enablement/surface/inputCancel/error/success/restart` | `desktop/workbench/rocketbrainTitlebar.ts` `openFindFilesDialog` 12789–12964; `desktop/keyboard-defaults.cjs` 134–135; `test/desktop-workbench.test.js` 16–170 | 0 |
| 037 DataGrip Find/Replace in Files | `partial` → `present-bounded` after `47976368` | `largestGap`, `nextTask`, `currentSource.entry/surface/result`, `GA.entry/enablement/surface/inputCancel/error/success/restart` | DataGrip Edit > Find and `Ctrl+Shift+F/R` now open the owned dialog. Attached local files have SQL mask hint, bounded preview, selected-match open and reviewable Replace handoff; see `docs/datagrip-find-in-files-source-130.md` and `test/desktop-workbench.test.js`. | 0 |
| 038 Create Test | `partial` → `present-bounded` | `largestGap`, `nextTask`, `currentSource.surface`, `GA.enablement/surface/error/success` | `src/java/create-test.js` 34–108, 111–204; `desktop/workbench/rocketbrainTitlebar.ts` `createTestDialog` 4636–4765; `test/java-create-test.test.js` 74–204; `test/desktop-workbench.test.js` 180–231 | 0 |
| 039 Diff Viewer | `partial` → retain | None established | `desktop/workbench/rocketbrainTitlebar.ts` `compareOptions`/`acceptRightDiff` 16350–16421; `test/desktop-workbench.test.js` 3446–3597. Project file/folder/clipboard/three-way paths were not found. | 0 |
| 040 Repair IDE / Invalidate Caches | `partial` → `present-bounded` | `largestGap`, `nextTask`, `currentSource.result`, `GA.restart` | `src/java/cache-recovery-vscode.js`; `desktop/workbench/rocketbrainTitlebar.ts` `openInvalidateCachesDialog` 13675–13772; `test/cache-recovery-vscode.test.js`; `test/java-cache-invalidation.test.js` 146–168; `test/desktop-workbench.test.js` 10660–10733 | 0 |
| 041 Services | `partial` → retain | None established | Java `src/java/run-tools.js` Webview and DB `src/db/services-vscode.js` TreeView remain separate; `test/desktop-workbench.test.js` 697–722 and 2738–2779 | 0 |
| 042 Updates | `partial` → `present-bounded` | `largestGap`, `nextTask`, `currentSource.surface`, `GA.enablement/surface/inputCancel/restart` | `desktop/workbench/rocketbrainTitlebar.ts` settings `updates` 684–691, manual check 16101–16112; `src/desktop-updater-vscode.js` 125–220; `test/desktop-workbench.test.js` 813–856; `test/desktop-updater.test.js` 282–345 | 0 |
| 043 IDEA Git mapping | `partial` → retain | None established | `desktop/workbench/rocketbrainTitlebar.ts` VCS Operations/Directory Mappings; `src/vcs/idea-directory-mappings-vscode.js`; `test/desktop-workbench.test.js` 9750–10092; `test/idea-directory-mappings-vscode.test.js` | 0 |
| 044 IDEA Home/recent/window policy | `partial` → `present-bounded` | `largestGap`, `nextTask`, `currentSource.surface/result`, `GA.entry/enablement/surface/inputCancel/error/restart` | `desktop/workbench/rocketbrainTitlebar.ts` `openHomeRecent`/`renderHomeRecents` 7780–7841 and settings `system-settings-java` 678–683; `src/java/project-import-vscode.js` `projectWindowChoice` 759–768, missing recent locator 1417–1437; `test/desktop-workbench.test.js` 875–900, 8906–9026 | 0 |
| 045 File Cache Conflict | `partial` → retain | None established | No Rocketbrain modified-since conflict dialog found. The `rb-conflicts-dialog` at `desktop/workbench/rocketbrainTitlebar.ts` 12468 is **Git Merge Conflicts**, not File Cache Conflict. Host save conflict remains the only known path. | 0 |
| 046 Java Ctrl+click | `partial` → retain | `largestGap`, `nextTask`, `GA.success/restart` | `desktop/patch-workbench.cjs` 139–160, 315–316; `src/java/startup.js` 76–175; adjacent library-source support in `src/java/library-source-vscode.js` 88–126; `test/desktop-java-definition-gesture.test.js`; `test/java-definition-gesture.test.js`; `test/java-library-source.test.js`. Source tests do not resolve the user's installed all-file failure. | 0 |

## Exact replacement wording for stale fields

### 033 — DataGrip project open

- `currentSource.surface.behavior`: “`choosePlacement` uses the saved `rocketbrain.datagrip.openProjectIn` Ask/New Window/Current Window policy for subsequent projects; Ask and Attach use a Quick Pick. New Project still uses an OS folder picker plus a separate name input.”
- `sourceGateAudit.restart.finding`: “Recent paths, last database mode, default attached folders, and the saved project-window policy survive source-level restart. Project groups and reopen-on-start behavior remain absent; installed restart is unpaired.”
- Keep `largestGap` and `nextTask`: a matching native New/Open/Attach project dialog and complete project asset model still need observation and implementation.

### 035 — Run Anything

- `largestGap`: “A central owned Run Anything popup now offers run configurations, build tasks, recent projects, IDE actions, typed terminal commands, and a working-directory chooser. Exact original popup geometry, command grammar, history persistence, and installed results remain unpaired.”
- `nextTask`: “Pair double-Ctrl, text entry, suggestion completion, context change, terminal command, debug modifier, Escape, history, and resulting task or editor in IDEA and installed Rocketbrain; implement only the observed missing history/grammar/placement branches.”
- `currentSource.surface`: `desktop/workbench/rocketbrainTitlebar.ts` / `openRunAnythingDialog` — central dialog, suggestions, context selector, action and recent-project branches.
- `currentSource.result`: `desktop/workbench/rocketbrainTitlebar.ts` / `openSelected` and `src/java/run-anything.js` / `executeDesktop` — selected configuration/task/project/action or typed terminal command; trust and supported debug targets are checked.
- `GA.enablement/surface/error/success/restart`: replace the old “known targets only / Quick Pick / no history” claims with “trusted Java workspace; owned popup and broad bounded targets; in-popup loading/trust/target errors; dispatch to the selected target; recent projects come from host recent state, but entered-command history after restart is not established.”

### 036 — IDEA Find/Replace in Files

- `largestGap`: “An IDEA-mode owned Find/Replace in Files dialog now previews up to 100 matching lines with case/word/regex/file-mask controls. Opening the Find Window transfers to the host Search view; Java module/scope choices, native replacement review/undo, popup geometry, and installed file changes remain unpaired.”
- `nextTask`: “Pair the original and installed IDEA dialog across workspace/module/scope, masks, invalid regex, preview selection, replacement review, Cancel, and file results; add missing scope and result behavior.”
- `currentSource.entry/surface/result`: `desktop/keyboard-defaults.cjs` `Ctrl+Shift+F/R` and `desktop/workbench/rocketbrainTitlebar.ts` `openFindFilesDialog`; the latter supplies the preview and transfers Find or Replace to Code OSS Search view.
- `GA.entry/enablement/surface/inputCancel/error/success/restart`: replace host-only statements with “IDEA-mode local workspace only; owned modal with bounded preview and masks; Escape/Cancel cancels pending search; preview and mask failures show in dialog; final Find Window and replacement are delegated to host Search; dialog-specific history/restart state is unverified.”

### 038 — Create Test

- `largestGap`: “A bounded Create Test flow supports imported Maven/Gradle modules with direct JUnit 5 or TestNG dependencies, a selectable library, selected public methods, fixtures, preview and no-overwrite creation. Library Fix/acquisition, superclass and inherited or overloaded method selection, original dialog placement, and paired installed result remain absent.”
- `nextTask`: “Observe and pair Ctrl+Shift+T and class Quick Fix for JUnit 5/TestNG Maven and Gradle; implement observed library Fix and inherited/overloaded method handling, then verify actual generated tests in the installed app.”
- `currentSource.surface.behavior`: “The owned modal selects an observed JUnit 5 or TestNG dependency, destination, fixtures and methods, and previews the generated file.”
- `GA.enablement/surface/error/success`: “Saved imported Maven **or Gradle** class with matching roots and a direct JUnit 5 **or TestNG** test dependency; selectable library in modal; missing/changed build and unsupported methods fail closed; selected test file is created without replacing an existing destination.”

### 040 — Repair IDE / Invalidate Caches

- `largestGap`: “Repair IDE has bounded refresh/index/re-sync steps; an enabled Invalidate and Restart action now reviews and clears only the current Java project's main Rocketbrain index. File-only repair, shared/all-project cache scopes, optional cache checkboxes, exact original notifications and installed restart remain absent.”
- `nextTask`: “Pair original Repair IDE and Invalidate Caches with the installed app through each step, Cancel, Just Restart, current-project invalidation and reopen; then add only safe and observed missing cache scopes.”
- `currentSource.result`: add `src/java/cache-recovery-vscode.js` / `registerCacheRecovery` for current-project `invalidateAndRestart` and `justRestart`, plus `src/java/cache-invalidation.js` / `stageCacheInvalidation` and `applyPendingCacheInvalidation` for the guarded restart transaction. Retain the reviewed index-generation route.
- `GA.restart.finding`: “Just Restart reloads without invalidation. The enabled Invalidate and Restart reviews and schedules current-project main Java index invalidation; broad cache checkboxes remain disabled. Installed restart is unverified.”

### 042 — Updates

- `largestGap`: “Installed desktop Settings now exposes Updates with automatic-check and stable/development/installed-channel choices; the updater offers Download Update, View Release and Remind Me Tomorrow. The offer remains a Code OSS notification rather than a reference-style update dialog; What’s New and installed update/restart placement are unpaired.”
- `nextTask`: “Pair Settings > Updates, channel changes, automatic checks, Remind Me Tomorrow, download confirmation and restart using an owned test release; implement observed missing dialog/What’s New flow.”
- `currentSource.surface`: `desktop/workbench/rocketbrainTitlebar.ts` / `settingsPages` plus `src/desktop-updater-vscode.js` / `offer` — settings page and notification offer.
- `GA.enablement/surface/inputCancel/restart`: “Desktop-only Settings controls stage and Apply automatic checks/channel; updater notification has Download/View/Remind Me Tomorrow; dismissal does not install, Tomorrow postpones discovery; verified installer launches after explicit confirmation, while installed restart/What’s New flow remains unpaired.”

### 044 — IDEA Home and recent projects

- `largestGap`: “Home search/recent opening, a moved local project's explicit locator, and Ask/New Window/Current Window settings for later Java projects now have source paths. Named recent groups, a Window project switcher, reopen-on-start, exact dialog placement, and installed results remain absent.”
- `nextTask`: “Pair Home, moved/missing recent path, File/Window menus, policy settings, already-open projects and restart in IDEA and installed Rocketbrain; implement recent groups, Window switcher and reopen policy.”
- `currentSource.surface/result`: `desktop/workbench/rocketbrainTitlebar.ts` / `renderHomeRecents` and `openHomeRecent`; `src/java/project-import-vscode.js` / `projectWindowChoice` and `openProject` — filtered recents, missing locator and saved window policy.
- `GA.entry/enablement/surface/inputCancel/error/restart`: “Home recent click and Settings window policy exist; missing local recent paths ask for an explicit replacement; Cancel or unfinished import leaves history unchanged; only successful opened/imported replacement swaps the recent row; policy persists. Grouping, Window switcher, reopen-on-start and installed restart are absent.”

### 046 — Java Ctrl+click

- `largestGap`: “The current source includes a patched Java Ctrl+click gesture, readiness forwarding and bounded JDT library-source handling. The old registered 0.59.0 failure is historical evidence, **not** proof of current installation behavior. The user's all-file installed failure, actual Enterprise cross-module destination, multiple-target chooser, popup placement and Back/restart sequence remain unpaired.”
- `nextTask`: “After the user announces Windows unlock completion, pair the same owned Java call sites in IDEA and the **current** installed Rocketbrain build, recording exact executable/PID/HWND, modifier, definition-provider result, target/chooser, Back and restart. Diagnose the all-file failure from those records before claiming navigation works.”
- Keep `currentSource.result`: `registerJavaDefinitionStartup` remains the definition request forwarder. `registerLibrarySources` in `src/java/library-source-vscode.js` is adjacent JDT library-source/decompiled-source support, not proof that an editor Ctrl+click reached it.
- `GA.success/restart`: “A managed JDT headless test previously returned an exact method and JDK source, and source gesture tests pass. The library-source test has one URI-shape pass and one runtime-dependent skip in this worktree. No current installed Ctrl+click, Enterprise target, or restart acceptance has been recorded.”

## Source-test execution in this recheck

The first direct `node --test` attempt in the isolated worktree failed to load missing local dependencies (`saxes`, `yauzl`); it did **not** establish product test failures. Reusing the already installed dependency directory through `NODE_PATH=D:\Workspace\Rocketbrain-source-081\node_modules` gave:

- `java-create-test`, `cache-recovery-vscode`, `datagrip-projects-vscode`, `idea-directory-mappings-vscode`, `java-library-source`: **53 passed, 0 failed, 1 runtime-dependent skip**.
- Selected `desktop-workbench` Find/Replace, Run Anything, Create Test, Updates, recent repair, Invalidate Caches cases: **13 passed, 0 failed**.
- `desktop-java-definition-gesture` and `java-definition-gesture`: **4 passed, 0 failed**.
- `desktop-settings-import` and `desktop-updater`: **26 passed, 0 failed**.

These checks support only the source claims above. They do not change any of the 16 paired-acceptance zeros.

## Subsequent 0.130 source change

After this read-only recheck, `47976368` connected the DataGrip Edit > Find menu and `Ctrl+Shift+F/R` to the owned local-file Find/Replace dialog. The dialog previews attached local files, suggests `*.sql`, opens a selected match, and transfers replacement to a reviewable Search view. The canonical P0 ledger now marks **037 `present-bounded`** on that source path. [The focused evidence](datagrip-find-in-files-source-130.md) records its limits. The original DataGrip and installed Rocketbrain pair for 037 remains unobserved.
