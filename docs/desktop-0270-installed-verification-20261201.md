# Desktop 0.27.0 installed verification (2026-12-01)

## Package and isolation

- Windows installer: `D:\Workspace\Rocketbrain-Desktop-0270-final3\RocketbrainDesktop-0.27.0-win32-x64-setup.exe`
- Installer SHA-256: `300a589c33692fb6cbc6c27cded59ad60f05f3afb6077701785076d1edfd0c34`
- Bundled VSIX: `D:\Workspace\Rocketbrain\rocketbrain-0.181.0.vsix`, SHA-256 `632009332b2e40973c78949c0d0620810ae487c18735e06745f76a2727c80dc5`
- Package receipt: `D:\Workspace\Rocketbrain-Desktop-0270-final3\desktop-package-receipt.json`; pinned Code OSS archive SHA-256 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`.
- Installed into `D:\Workspace\Rocketbrain-Desktop-0270-final3\installed-isolated` with `/RB_ISOLATED=1` and separate disposable user, extension, and shared-data directories. Installer log ended normally; `Rocketbrain.exe` and `.rocketbrain-isolated` exist. The regular Desktop 0.26.0 installation was left in place.

## Installed controls exercised

These checks used the installed executable at a 1200-pixel-wide window through its local DevTools protocol. The click results are in `D:\Workspace\Rocketbrain-Desktop-0270-final3\baseline-ui-result-recheck.json`; screenshots are local evidence and are not committed.

| Action | Observed result | Local screenshot |
| --- | --- | --- |
| First launch, **Skip Import** | Overlay closed; Java Home showed vertical Open, New, Clone, Import actions on the left and centered New File, Open File, Terminal actions. Top run controls did not overlap the mode switch. | `D:\Workspace\Rocketbrain-Desktop-0270-final3\baseline-cdp-java-home.png` |
| **Database Mode** | Database Explorer opened on the left with a complete heading, MySQL/MariaDB source actions, and a centered New Data Source action. The empty Code OSS logo and shortcuts were absent. | `D:\Workspace\Rocketbrain-Desktop-0270-final3\baseline-cdp-db-mode.png` |
| Center **New Data Source**, then **Cancel** | Add Data Source dialog opened and closed. | `D:\Workspace\Rocketbrain-Desktop-0270-final3\baseline-cdp-add-data-source.png` |
| Explorer **MySQL**, then **Cancel** | MySQL Data Source dialog opened directly and closed. | `D:\Workspace\Rocketbrain-Desktop-0270-final3\baseline-cdp-mysql-data-source.png` |
| Top **Files** | Dedicated Files tree opened in the right dock, with Scratches and Consoles. Native Explorer no longer occupied the top of that dock; header actions rendered as compact icons. | `D:\Workspace\Rocketbrain-Desktop-0270-final3\baseline-cdp-files.png` |

Craft Anything CLI 0.6.1 captured the final installed executable's first-run screen with `--clean-room` and `native-window-capture`: evidence ID `ev_e0683cc9af3f4117c567f1c0cae5789ac3d5da8d9dbf4674d326a9e9df562b68`, screenshot `D:\Workspace\Rocketbrain-Desktop-0270-final3\craft-java-first-run.png`, UI tree `D:\Workspace\Rocketbrain-Desktop-0270-final3\craft-java-first-run-ui.json`. The CLI capture confirms the startup view; the individual button clicks above were verified separately through the installed renderer.

The installed **Visual Studio Code** import path was also clicked using a disposable source at `D:\Workspace\Rocketbrain-Desktop-0270-final3\settings-import-appdata\Code\User\settings.json`, containing only `editor.fontSize: 17`. Preview showed `editor.fontSize: 17 (was unset)`, **Import Editor Settings** wrote 17 to the isolated target profile, and the disposable source remained unchanged. Result: `D:\Workspace\Rocketbrain-Desktop-0270-final3\settings-import-ui-result.json`; preview screenshot: `D:\Workspace\Rocketbrain-Desktop-0270-final3\settings-import-preview.png`. The real `%APPDATA%\Code` profile was not used.

## Remaining verification and placement gaps

- The right dock still shows a separate native **OUTLINE** tab beside **FILES** in Database mode. Hiding it while preserving Java's user-selected Structure visibility and custom layouts requires a mode-specific native view restoration pass.
- The Database Explorer header still contains several small command icons; their grouping and overflow have not been compared action by action against the reference at multiple widths.
- The final installer was not used for a live MySQL/MariaDB connection, Full-Text Search, or database mutation. Source-level tests cover these paths separately; installed behavior with a disposable server remains unverified.
- JetBrains settings import is presented as unavailable in the first-run flow. The tested import path above covers only an allowlisted VS Code editor setting.
- Java project import and multi-module build were not exercised in this final isolated installation. Their source and integration tests are reported separately.

The focused Desktop tests passed 62/62 after the final header change; the broader source suite reported 212 passed and one live-only skip before the final package-only title/icon change. `node scripts/build.js`, VSIX packaging, and `git diff --check` passed.
