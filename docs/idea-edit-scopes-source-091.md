# Project Edit Scopes: source implementation and evidence

## Evidence boundary

- The saved Craft Anything CLI observation in `docs/idea-view-settings-cli-followup-20261203.md` records **Edit Scopes** in the IntelliJ Project Options menu, following **Sort By**. That observation does not include opening the original Scopes dialog.
- [IntelliJ Project tool window](https://www.jetbrains.com/help/idea/project-tool-window.html) documents custom scope views in the Project view selector and an **Edit Scopes** entry that opens the Scopes dialog. [Scopes and file colors](https://www.jetbrains.com/help/idea/configuring-scopes-and-file-colors.html) documents named file sets, include/exclude editing, and applying changes. [Scope language syntax](https://www.jetbrains.com/help/idea/scope-language-syntax-reference.html) documents the broader original pattern language.
- The original dialog geometry, field order, save flow, and installed Rocketbrain interaction are **not directly observed**. This source implementation does not claim visual or behavioral parity for those details. GUI input remains pending Windows unlock and integration.

## Implemented subset

- **Project Options → Edit Scopes** opens an editor for workspace-local named scopes. Add, rename, remove, include, exclude, Apply, Cancel, close, and Escape operate on a draft. Apply saves through the Project extension host; Cancel and Escape discard the draft.
- Saved scopes appear in the Project view selector or tabs. Choosing one filters the Project tree, while its parent directories remain visible. The current view and scopes persist in workspace state. Removing the current scope selects **Project Files**.
- The parser accepts only project-relative `file:` entries: an exact file, `file:dir/*` for direct files, and `file:dir//*` for nested files. `file://*` covers the workspace root. Traversal, absolute paths, arbitrary wildcards, grammar operators, control characters, and non-file expressions are rejected. There is no code or regular-expression evaluation.
- This scope model applies to local workspace folders. It does not implement the complete IntelliJ scope grammar, `.idea/scopes` shared files, remote workspaces, file colors, or scope selection for other tools.

## Source checks

- `node --test test/project-scopes.test.js test/project-tree.test.js test/project-window.test.js`: 22 passed.
- `node --test test/desktop-workbench.test.js`: 241 passed, including menu entry, draft cancellation, saved view selection.
- `node scripts/build.js`: passed. These are source and simulated workbench checks, not installed-app input verification.
