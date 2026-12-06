# P0-SCREEN-045 File Cache Conflict: source implementation

## Reference and boundary

The [IntelliJ IDEA 2026.3 File cache conflict page](https://www.jetbrains.com/help/idea/file-cache-conflict.html) documents a conflict when an external process changes an open file that has unsaved editor changes. It names **Load FS Changes**, **Keep Memory Changes**, and **Show Difference**; the difference view places the filesystem version on the left and the in-memory version on the right. The [save and revert page](https://www.jetbrains.com/help/idea/saving-and-reverting-changes.html) describes save and autosave behavior. These are public behavioral references. No JetBrains code or resources were copied.

The pinned Code OSS host already detects `FILE_MODIFIED_SINCE` on save in `D:\Rocketbrain-CodeOSS\v143-source\src\vs\workbench\contrib\files\browser\editors\textFileSaveErrorHandler.ts`. Its notification offers Compare and Overwrite. Its conflict-resolution diff provider is in `src/vs/workbench/contrib/files/common/files.ts`. A dirty model is skipped during ordinary external-file refresh in `src/vs/workbench/services/textfile/common/textFileEditorModelManager.ts`, so the save notification alone cannot supply the earlier IDEA-style decision surface.

## Source entry, surface, result

| Route | Exact source path | Result |
| --- | --- | --- |
| Workbench registration and pinned compiled service bindings | `desktop/patch-workbench.cjs`; `desktop/workbench/rocketbrainTitlebar.ts` | Injects `ITextFileService` and `IFileService`, constructs the controller, and inserts the controller before the titlebar contribution in the compiled bundle. The compiled patch checks the pinned service identifiers. |
| Trigger | `desktop/workbench/rocketbrainFileConflict.ts`, `installFileCacheConflictReview` and `checkFileCacheConflict` | Watches text-model resolve/dirty/save/revert, actual file-change events, window focus, active editor, and save error. A dirty buffer plus a disk version different from its remembered base and current buffer opens review. |
| Popup | `desktop/workbench/rocketbrainFileConflict.ts`, `showNextFileCacheConflict`; `desktop/workbench/rocketbrainWorkbench.css` | Modal File Cache Conflict with file path, Load FS Changes, Keep Memory Changes, Show Difference, and Cancel. Missing/unreadable disk states disable unsafe choices. |
| Load FS Changes | `showNextFileCacheConflict` | Rechecks the buffer version and disk contents/stat, then calls the host model's forced revert. |
| Keep Memory Changes | `showNextFileCacheConflict` | Rechecks the buffer and disk, writes the editor snapshot through `ITextFileService.write` with the observed disk `mtime` and `etag`, then reverts the unchanged buffer from that written file to clear dirty state. A later buffer edit is not reverted. |
| Show Difference | `showNextFileCacheConflict` | Opens the Code OSS conflict-resolution diff provider with disk as original/left and dirty editor as modified/right; neither version is saved. |
| Cancel/error | `showNextFileCacheConflict` | Cancel closes the modal and leaves both versions intact. Read failure, a second disk or buffer change, or write failure leaves the editor dirty and shows an error in the modal. |

The host file service checks `mtime` and `etag` before writing; this is its dirty-write guard, not an atomic compare-and-swap against every external process. A file can still change between its validation and write. The source implementation therefore preserves the host's existing save-conflict notification as a fallback and does not claim race-free cross-process writes.

## Seven-gate audit

| Gate | Bounded source result | Still missing |
| --- | --- | --- |
| Entry | Actual file-change, focus, tab, and save-error event paths are wired to dirty text models. | Installed desktop input observation is pending unlock. |
| Conditions | Same disk content is ignored; missing/unreadable disk and a changed editor buffer are handled. | File move/rename and provider-specific resources are outside this `file:` route. |
| Surface | Modal with path and three documented actions; compare opens disk-left/memory-right diff. | Pixel/layout parity with the installed IDEA modal is unverified. |
| Input/cancel | Buttons and Escape; Cancel preserves disk and buffer. | Diff merge interaction uses the Code OSS editor, not a dedicated JetBrains-style merge surface. |
| Error | Stale disk/buffer, read failure, and write failure keep the dirty buffer and show an error. | No guaranteed atomic cross-process write; no dedicated recovery history UI. |
| Success | Selected disk content loads, or selected memory snapshot is written; diff leaves both intact. | Undo/Local History parity needs separate source and installed review. |
| Restart | Resolved file is persisted by the host file service. | Unresolved modal and review choice are not restored after restart. |

## Checks

`test/desktop-workbench.test.js` drives the actual service listeners with a dirty model and external disk event, then tests modal entry, each action, Cancel, focus/save-error fallback, same-content suppression, stale disk and buffer, missing file, and unreadable file. This is source-level evidence only; it does not establish installed IntelliJ or Rocketbrain parity.
