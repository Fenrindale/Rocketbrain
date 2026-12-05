# DataGrip screen-flow deduplication

Eight article-derived follow-ups were compared by entry, interaction, and result against the canonical DataGrip P0 screen contracts and 25 supplemental screen candidates. The official articles were reopened on 2026-12-05. No installed application was operated, and this is not an implementation verdict.

**2** are already represented by supplemental candidates; **6** need separate installed-screen review.

| Official topic | Decision | Existing or adjacent screen IDs | Flow boundary |
| --- | --- | --- | --- |
| [Confirm Drop dialog](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html) | Distinct screen review | P0-SCREEN-014, P0-SCREEN-019 | Explorer context menus and Create/Modify dialogs are covered; no canonical acceptance gate describes destructive Drop preview, cancel, or execution. |
| [Menus and toolbars](https://www.jetbrains.com/help/datagrip/2026.3/customize-actions-menus-and-toolbars.html) | Same flow; reuse candidate | DG-UIREF-SCREEN-104-MENUS_AND_TOOLBARS_APPEARANCE_SETTINGS, P0-SCREEN-020 | Existing supplemental candidate already tests the settings editor, action order, Apply, and restore; add toolbar context entry to that candidate rather than count a second screen. |
| [Project analysis](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html) | Distinct screen review | P0-SCREEN-033 | Project New/Open acceptance ends with files attached and reopened; it does not test analysis progress, the Processes dialog, or pause/resume. |
| [Scopes and file colors](https://www.jetbrains.com/help/datagrip/2026.3/configuring-scopes-and-file-colors.html) | Same flow; reuse candidate | DG-UIREF-SCREEN-104-SETTINGS_SCOPES, DG-UIREF-SCREEN-104-SETTINGS_FILE_COLORS, P0-SCREEN-020 | The two existing supplemental candidates already cover scope creation and color association, including Apply and the resulting Files or tab state. |
| [Report connection issues](https://www.jetbrains.com/help/datagrip/2026.3/reporting-connection-issues.html) | Distinct screen review | P0-SCREEN-030 | Data Sources and Drivers acceptance covers connection failures and driver configuration, but no JDBC Log Settings dialog or diagnostic output. |
| [Database objects list in the database tree is not accurate](https://www.jetbrains.com/help/datagrip/2026.3/reporting-database-objects-list-in-the-database-tree-is-not-accurate.html) | Distinct screen review | P0-SCREEN-014 | Database Explorer acceptance covers tree contents and refresh errors, but not diagnostic file generation or its notification link. |
| [Generate code](https://www.jetbrains.com/help/datagrip/2026.3/generating-code.html) | Distinct screen review | P0-SCREEN-014, P0-SCREEN-019 | Explorer New/context menus and Create/Modify schema editors do not test this Generate popup or Java file output. |
| [Notifications](https://www.jetbrains.com/help/datagrip/2026.3/notifications.html) | Distinct screen review | P0-SCREEN-020, P0-SCREEN-032 | Canonical settings acceptance covers Database and Keymap, while first-run acceptance only mentions a notification; neither tests notification preferences or the tool window. |

The prior triage label for **Project analysis** points to Help Diagnostics, while the official article describes status-bar analysis and the Processes dialog. Two reporting articles also have more specific data-source Diagnostics actions than their generic prior summaries. The adjacent JSON records those corrections without changing the canonical triage file.

`node scripts/build-datagrip-screen-flow-dedupe-105.mjs --check` validates input IDs and compares this addendum byte for byte.
