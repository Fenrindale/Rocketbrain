# Desktop 0.152.3 isolated installation review

2026-12-07. This candidate uses Code OSS 1.143.1, Rocketbrain Desktop
0.152.3 and built-in extension 0.302.2. It was installed at a separate QA
destination. The registered user installation was unchanged. The installed
Workbench file matches the package receipt.

| Item | Verified value |
| --- | --- |
| VSIX | 41 files, ZIP CRC and payload equality checked; SHA-256 `d930bd3d8891ffa35e565b8f3dc13ed20629e172acd7f06794dfa8160b672321` |
| Installer | SHA-256 `a6a8aa6b2c27b82a39306008bc3092e3aba40d037fb755ab73338235d8ce8cbc` |
| Installed Workbench | SHA-256 `3182cc0edc9de4ed5f6f43e94f24eb205484acdd97bcccd8673546a6557d1784` |

The source changes target three gaps found in the paired Java navigation
observation: a narrower Project pane and lower method row, failure to open a
selected Project file with Enter, and missing local declaration navigation
when the Java engine is not ready. Java default layout, Project tree and Java
navigation focused tests passed 393, 40 and 44 cases respectively. The local
resolver deliberately abstains on ambiguous calls, and the ready JDT provider
remains authoritative.

In a fresh isolated profile with the public Maven fixture, the first-run
Import Settings page opened. Skip Import reached the Java Project tree. The
1400 × 992 screen showed a Project pane close to the original 440px reference
width. Exact-window guarded clicks expanded the five nested source folders and
selected `App.java`. The subsequent Enter request sent 2/2 key events to the
verified foreground QA window, but the before and after image hash was
identical: no editor opened. A guarded double-click on the selected file did
open `App.java`. The private records are `rb-01523-app-select-001`,
`rb-01523-app-open-002` and `rb-01523-editor-baseline-001` under the ignored
paired-capture directory. An earlier Enter attempt sent no input because the
foreground guard saw a transient other window.

The original IntelliJ reference remains at screen (1121,238) in a 1400 × 992
window. The method row now appears much closer to that location, but the QA
session ended at the agreed five-minute limit before a same-coordinate Ctrl
hover or click. The local no-JDK navigation fallback is therefore source
tested only. **No P0 paired screen gate is accepted** from this candidate.
The 216-row status and provider coverage are unchanged. No public release was
published.
