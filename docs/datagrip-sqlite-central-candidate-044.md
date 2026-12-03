# SQLite central data source candidate

This isolated next-version branch connects the existing local SQLite snapshot backend to the central **Data Sources and Drivers** dialog. It follows the **Default → File** branch described in the [official DataGrip SQLite guide](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html). The source requirements remain [DG-003](ui-reachability-audit.md) and the [seven-provider connection acceptance cases](datagrip-p0-connection-acceptance-cases-20261203.md). This is implementation evidence, not an original DataGrip screen observation.

| Step | Candidate behavior | Evidence |
| --- | --- | --- |
| Add and edit | SQLite appears in the central provider list; the General tab accepts a name and an existing local file. A native file chooser fills the path. | Dialog and desktop DOM tests |
| Test, Apply, Cancel | Test opens a bounded read-only snapshot and stops it without saving. Apply validates and stores the profile; Cancel discards unsaved edits. | Disposable SQLite file and dialog tests |
| Reopen | Saved profiles survive a new dialog session and appear in Database Explorer. Selecting one opens the same snapshot backend and its table/view catalog. | Restart and Explorer tests |
| Safety | A trusted workspace is required. URL-only and Windows UNC paths are rejected; no password is stored. Stale profile revisions are rejected. | Adapter and command bridge tests |

The backend retains its existing 32 MiB file limit and rejects WAL-mode files. New SQLite files, in-memory databases, URL-only connections, network/WSL files, additional schemas, driver downloads, central data editor parity, and a full DataGrip table action flow are outside this candidate. Explorer object activation currently opens schema text, and the query console uses the pre-existing SQLite path. It has not been tested in a native Rocketbrain installation or compared with the original SQLite dialog under the same conditions. No cell in the 51-provider × 7-gate acceptance census is promoted to complete by this branch.

Verification on this branch: `node --test test/sqlite-dialog-adapter.test.js test/sqlite-profile-tree.test.js test/sqlite-file.test.js test/sqlite-cell-edit.test.js test/desktop-workbench.test.js test/data-source-dialog-session.test.js test/database-explorer-context.test.js` and `node scripts/build.js`.
