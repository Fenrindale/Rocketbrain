# 0.43 installed import first pages QA

`test/idea-import-first-pages-installed-043.cjs` is an opt-in Windows check of the installed Rocketbrain UI. It creates a disposable Maven project and an ordinary Java source folder under ignored `research/captures`, launches only an installer-created isolated `Rocketbrain.exe` at the requested exact version, and checks the executable PID and window handle before native chooser input through `scripts/desktop-import-native-dialog.ps1`.

The test checks Home **Open** in the upper-left project actions, its native `Open File or Project` chooser and Cancel; then clicks **File > New > Project from Existing Sources…**, chooses the Maven fixture in the native `Select Directory to Import` chooser, and checks the method dialog. It checks the ordinary source fixture through the same installed command with a fixture URI, including Name, Location, Format, source roots, Back, Cancel, and no workspace or fixture change. The external Maven branch is checked through `awaiting-configuration`; this is not an import completion test.

The source checks `node --check test/idea-import-first-pages-installed-043.cjs`, PowerShell parsing, and `node --test src/java/project-import.test.js test/desktop-workbench.test.js` can run without an unlocked desktop. **Do not run the installed check, its native chooser helper, Craft input, or an installer until the user explicitly confirms Windows is unlocked.** After that confirmation, use a 0.43.0 isolated installation and run:

```powershell
$env:RB_IMPORT_FIRST_PAGES_QA = '1'
node test/idea-import-first-pages-installed-043.cjs '<isolated Rocketbrain.exe>' 'D:\Workspace\Rocketbrain\research\captures' 0.43.0
```

Use the `research/captures` directory in the checkout that contains the test script. The output has `assertions.json`, screenshots, chooser details, and `failure.txt` on failure. The native chooser path-entry sequence is prepared but has not been observed in Rocketbrain while Windows remains locked; a failed chooser step is a failed installed check and must be investigated before claiming coverage.
