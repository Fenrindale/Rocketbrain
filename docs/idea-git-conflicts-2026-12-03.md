# IDEA Git conflict flow: first implementation slice

Requirement: `P0-SCREEN-022` (Merge Conflicts dialog and per-file merge entry).

## Reference behavior

The [IntelliJ IDEA 2026.3 conflict guide](https://www.jetbrains.com/help/idea/resolve-conflicts.html) describes a Conflicts dialog after Git detects a conflict. Closing it leaves a Merge Conflicts entry in the Commit tool window. The list offers Accept Yours, Accept Theirs, and Resolve Manually. Double-clicking a file opens a three-pane merge tool: local and incoming versions on the sides, editable result in the center. Apply Changes completes that file; Save and Close returns to the remaining list. Accept and Finish is available only after the conflicts are resolved.

The exact Code OSS base used by Rocketbrain, `e646868227c3e3a9e3f24277c8c7220be42c0be7`, has a [Git `merge` resource group](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/extensions/git/src/repository.ts) and [`git.openMergeEditor` / `git.acceptMerge` commands](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/extensions/git/src/commands.ts). The installed 0.33.0 payload also registers `git.openMergeEditor` in its bundled Git extension.

## Implemented in the workbench source

- Git > Resolve Conflicts and the Commit/Source Control title action open one central conflicted-file list.
- The list reads the Git provider's live `merge` resource group. It includes the file, project-relative path, and repository, and updates as the provider reports resource changes.
- Resolve Manually and double-click hand the selected file URI to the built-in Code OSS Merge Editor. The list closes before the editor opens.
- Cancel and the close control dismiss only the list. They do not stage files, accept a side, or change the unresolved Git index.
- The existing Code OSS Merge Editor owns its result editing and accept flow. The Git extension stages only after its `mergeEditor.acceptMerge` result reports success.

## Still required for reference parity

- Automatically open the list after a Git operation creates conflicts.
- Match the exact IDEA three-pane layout and keep the conflicted-file list integrated with that merge surface.
- Add per-file Accept Yours / Accept Theirs, Save and Close, sequential next-file, and Accept and Finish behavior with explicit review and safe cancellation.
- Verify button placement and actions in both installed IDEA and an installed Rocketbrain build. Windows was locked during this source change, so no installed click or visual parity claim is made.

## Verification

`node --test test/desktop-workbench.test.js`: 81 passed. The focused test checks both entry points, two-file selection, cancel without Git mutation, handoff to `git.openMergeEditor`, and empty-list behavior. This is a workbench test, not an installed UI test.

`node --test test/desktop-keyboard-defaults.test.js`: 8 passed, including the new Find results F4, Ctrl+F5, and Alt+3 routing checks.
