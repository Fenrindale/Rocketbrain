# Advanced Settings: editor tab double-click

Source baseline: `41c6b322` (0.89). Requirement: `IDEA-SETTINGS-ADVANCED-097`, `P0-SCREEN-006`.

The official IntelliJ IDEA 2026.3 Advanced Settings page lists an Editor Tabs option to hide or restore all tool windows by double-clicking an editor tab. Rocketbrain previously showed only an unavailable notice on that page. The option now appears in Settings > Advanced Settings and uses the same tool-window toggle as the Window menu and `Ctrl+Shift+F12`.

The option is off until enabled. Settings stages the checkbox; Cancel discards it, while Apply saves it in the application profile. A new window reads the saved value. When enabled, a left-button double-click on a file tab in the editor group calls the toggle and consumes the native double-click event, which would otherwise pin a preview tab or resize an editor split. Tab action buttons and tabs outside the editor part are excluded.

Source checks: `node --test test/desktop-workbench.test.js` covers Settings staging, Apply, Cancel, persistence, hide/restore, and target filtering. This change was not clicked in either installed application while Windows remained locked; visual placement and native input remain to be verified after unlock. The remainder of Advanced Settings still has an explicit availability note.

Reference: [IntelliJ IDEA Advanced Settings, Editor Tabs](https://www.jetbrains.com/help/idea/2026.3/advanced-settings.html#editor-tabs).
