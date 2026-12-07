# Desktop 0.152.4 isolated installation review

2026-12-07. The 0.152.3 installed test sent Enter to a selected `App.java`
Project row, but Code OSS `list.select` won because the Desktop key resolver
filtered the bundled extension keybinding. This revision re-registers the
Project-specific Enter and adjacent navigation keys in the native resolver,
guarded to the Java Project tree. The selected item is read from the TreeView
selection. Focused Project and keyboard tests passed 70/70.

| Item | Verified value |
| --- | --- |
| VSIX | 41 files, ZIP CRC and payload equality checked; SHA-256 `bcf6d62e9e4e1c21bd3a64b3e3f1ed0dd44af4261d7689dd0c1a073203ca47e8` |
| Installer | SHA-256 `71fb82ede68fa5685c2ceabaeda6bcd7bb16f1b2db9e578b8e3b7a206723602e` |
| Installed Workbench | SHA-256 `c581d83cb7e1b9146fb8fb7acedacd6a9e185186c0beb9c0e3023362423293b2` |

The candidate is installed in a separate QA destination; the registered user
installation was unchanged. The installed extension version is 0.302.3 and
the installed Workbench hash matches the package receipt. A fresh installed
GUI Enter action and same-position Ctrl hover/click have not yet been
recorded. No canonical P0 paired screen gate is accepted, and no public
release was published.

The earlier full offline run reported 4,093 passed, 328 skipped and one
SQLite file-snapshot failure across 4,422 tests. The focused SQLite test
subsequently passed 27 isolated reruns. Its fail-closed file-identity guard
remains intact. The full run was not a frozen 0.152.4 source snapshot; public
CI on the committed snapshot is the next broad gate.
