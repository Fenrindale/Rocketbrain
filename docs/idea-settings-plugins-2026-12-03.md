# Settings and Plugins desktop screen, 2026-12-03

## Reference contract

- IntelliJ IDEA 2026.3 [Settings dialog](https://www.jetbrains.com/help/idea/settings-preferences-dialog.html): left category tree and search, detailed settings on the right, and OK, Apply, Cancel actions.
- IntelliJ IDEA 2026.3 [Plugins settings](https://www.jetbrains.com/help/idea/plugins-settings.html) and [Manage plugins](https://www.jetbrains.com/help/idea/managing-plugins.html): Installed, Bundled, Marketplace, disk installation, enable/disable, and restart prompts.
- Code OSS 1.143.1 [extension workbench service contract](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/workbench/contrib/extensions/common/extensions.ts) is the implementation boundary for compatible extension management. The fixed installed bundle exposes `configurationService`, `extensionsWorkbenchService`, `extensionGalleryService`, `extensionEnablementService`, and `fileDialogService` once each.

## Implemented source behavior

- `Ctrl+Alt+S`, the top Settings button, File > Settings, the first-run Settings action, and the native `workbench.action.openSettings` command open one central dialog.
- The left side searches supported categories. The right side edits registered application or project settings. Changed values stay in a draft until Apply or OK; Cancel drops unapplied drafts. Apply leaves the dialog open; OK closes it after successful writes. Configuration service errors keep failed drafts visible.
- Plugins lists compatible installed and bundled Code OSS extensions. Enable/disable and `.vsix` installation are staged until Apply or OK. The current Rocketbrain extension cannot disable itself in this dialog. A compatible configured gallery can be searched and installed through Code OSS services. Without one, Marketplace states that no compatible repository is configured. JetBrains ZIP/JAR plugins are not accepted as VSIX packages.
- A restart action appears only when the extension workbench service reports one. Data Sources `Ctrl+Alt+Shift+S` uses the actual `datagrip` context and does not overlap the selected source editor shortcut.

## Verification and remaining work

- Source tests exercise command routes, search, draft Apply/OK/Cancel, plugin enable/disable, staged VSIX installation, disabled gallery messaging, restart command, and key scope. This is not installed application click or visual parity verification.
- The installed application was locked during this source round. Visual comparison, keyboard press, real extension installation, and restart still need installed UI verification. The Code OSS extension repository is not configured in the current product build, so an online Marketplace install is unavailable there.
