# Workbench Settings catalog extraction

2026-12-06. This change moves the existing Settings page catalog and the Quick Lists/File Colors state readers from `rocketbrainTitlebar.ts` to `rocketbrainSettingsCatalog.ts`. The Workbench still opens the same menu and Settings routes and uses the same storage keys. No visible behavior or feature status is changed by this source split.

The titlebar source is **1,047,687 → 1,020,821 bytes**, a reduction of **26,866 bytes**. The new module is 27,855 bytes. The source patch copies the new module beside the titlebar. The compiled patch injects its transformed body before the titlebar registration in the same pinned Code OSS workbench IIFE.

The Settings catalog tests cover the Editor/File Types, Appearance/Menus and Toolbars, File Colors and Advanced Settings paths, caller-owned storage keys, Quick Lists normalization, and duplicate File Colors rejection. The full Workbench source suite passes **355/355**. A single original bundle extracted from the pinned VSCodium 1.143.17232 archive matched SHA-256 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`; the compiled patch and `node --check` passed with resulting SHA-256 `4428352b7d393e97f27800706d18a9419cc69893ebc7f0b5efb5411e0ca2dba3`. These checks do not establish installed IntelliJ or Rocketbrain UI parity.
