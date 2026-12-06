# DataGrip Find/Replace in Files source route

Date: 2026-12-06. Scope: P0-SCREEN-037, source only. The original DataGrip and installed Rocketbrain pair has not been exercised; paired screen acceptance remains **0**.

The DataGrip Edit > Find submenu and `Ctrl+Shift+F` / `Ctrl+Shift+R` now call the owned Find/Replace in Files dialog in `desktop/workbench/rocketbrainTitlebar.ts`, as IDEA mode already does. The dialog searches attached local `file:` folders through the bounded text search service and previews at most 100 matching lines. The database-mode file-mask hint shows `*.sql`, but the mask is optional so a project-wide search includes other text files. A selected preview row opens the file at the matching line. Find transfers the query and options to the Find Window. Replace transfers the replacement to a reviewable Search View; opening the dialog or pressing Escape does not edit files. With no attached local folder, the dialog states what is needed and leaves its action disabled.

Source checks: seven focused Find/Replace Workbench tests and the keybinding test passed. `node scripts/build.js` passed after linking this isolated worktree to the root workspace's existing dependencies. The first build attempt failed solely because this separate worktree had no `mysql2` package on its own module path; it was not a product regression.

Boundaries: local attached files only; database object/row full-text search is a separate flow. Original DataGrip popup position, project scopes, result tool window behavior, replacement review details and installed key/menu acceptance remain to be observed together. This route does not establish visual or functional parity.
