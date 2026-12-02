# Settings and View installed-app check

`test/settings-view-installed-041.cjs` is a prepared installed-app check for the 0.41 Settings and View changes. It has **not yet been run against a 0.41 installed build**. The 0.40 installed-app check must finish before this script starts another Rocketbrain GUI process.

Run from the repository root after installing the 0.41 build:

```powershell
node test/settings-view-installed-041.cjs 'D:\path\to\Rocketbrain.exe' 'D:\path\to\qa-evidence' 0.41.0
```

The script starts the installed executable with a fresh profile, an isolated test extension, and no inherited credentials. It clicks the visible Settings navigation rows after `Ctrl+Alt+S`. It stages and cancels Appearance and editor changes, applies changes through the actual dialog, then checks the Workbench compact class, tool window bar visibility, editor line-number gutter, and tab rows. It opens `View > Appearance > Appearance Settings` and toggles Tool Window Bars from that menu. Finally, it relaunches the installed app with the same profile to check saved values.

On success it writes `assertions.json` and screenshots under a new `settings-view-*` evidence directory. On failure it writes `failure.json` and `failure.png`. A prepared script and source tests do not count as installed-app verification; record the installed build path, run result, and evidence directory only after execution.
