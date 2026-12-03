# Settings and View installed-app check

`test/settings-view-installed-041.cjs` passed against the isolated 0.41.0 installer candidate at `D:\Rocketbrain-CodeOSS\qa-install-0410-candidate\Rocketbrain.exe` on 2026-12-03. The bundled extension is 0.195.0. Private evidence is in the gitignored `research/captures/settings-view-0410-candidate/settings-view-NmUC1C` directory.

Run from the repository root after installing the 0.41 build:

```powershell
node test/settings-view-installed-041.cjs 'D:\path\to\Rocketbrain.exe' 'D:\path\to\qa-evidence' 0.41.0
```

The script starts the installed executable with a fresh profile, an isolated test extension, and no inherited credentials. It clicks the visible Settings navigation rows after `Ctrl+Alt+S`. It stages and cancels Appearance and editor changes, applies changes through the actual dialog, then checks the Workbench compact class, tool window bar visibility, editor line-number gutter, and tab rows. It opens `View > Appearance > Appearance Settings` and toggles Tool Window Bars from that menu. Finally, it relaunches the installed app with the same profile to check saved values.

The installed run pressed `Ctrl+Alt+S`, clicked the Appearance, Editor Appearance, and Editor Tabs tree rows, and checked Cancel, Apply, and OK. Compact mode and tool window bars changed visibly. Editor line numbers disappeared from the gutter, and 14 open files changed from one to multiple tab rows. The collapsed top-left main menu opened `View > Appearance`; `Appearance Settings` reached the matching Settings page, and `Tool Window Bars` toggled the same state. After relaunch with the same isolated profile, compact mode, tool window bars, line numbers, tab rows, and icon settings matched the saved values. `assertions.json` records `cancelledDrafts`, `viewMenuRoute`, and `persistedAcrossRestart` as true with no renderer errors. The GUI process closed after verification.

Two earlier runs stopped at test selectors for the collapsed main menu, then at a test mouse coordinate that hovered Edit. The harness was corrected and the same candidate passed. No product source was changed. This installed result covers the listed controls and paths; other Settings rows and original IntelliJ same-condition outcomes remain unverified.
