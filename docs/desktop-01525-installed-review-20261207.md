# Desktop 0.152.5 isolated installation review

2026-12-07. This candidate restores native Desktop routing for Project and
DataGrip keys filtered from bundled extension contributions. It canonicalizes
local Java definition paths across Windows short aliases while rejecting
workspace escape and links. Maven import now records which Eclipse metadata
JDT created, keeps user metadata visible, and requires explicit review plus a
verified backup when existing settings may be changed.

| Item | Verified value |
| --- | --- |
| VSIX | 41 files, payload equality and ZIP CRCs checked; SHA-256 `bcb054bef503e9724302e45d2ef9e44fdf9fe749f098f0f54f874220707781a4` |
| Installer | SHA-256 `758a5caf3a25e0369d6727f630d1615ca32153609592a160eef2c713a96405a0` |
| Installed Workbench | SHA-256 `96a9b4cce15b4833e5e1a3fbd3168e2e8c51aada8be22df99a05ab58205a4004` |

The candidate was installed in a separate QA destination. The installer
verified that the registered user installation and shortcuts did not change.
The installed product reports Desktop 0.152.5 and bundled extension 0.302.4;
its Workbench hash matches the package receipt.

The focused keyboard, Java navigation, Maven metadata, project import and
Project view run reported 93 passed, one environment-only Windows 8.3 alias
skip, and zero failures. The broader targeted metadata/import run reported
96 passed, one environment-only alias skip, and zero failures. The source
census and 5,135-file public worktree audit passed. The public GitHub CI and
installed GUI actions are pending; no canonical original/installed P0 screen
pair is accepted and no public release was published.

The first metadata scan remains synchronous. The review measured about
1.16 seconds for initial inspection and 2.24 seconds to capture provenance
in the integration worktree. Large project responsiveness requires installed
measurement. A settings-bearing Maven project can proceed only after its
existing metadata is reviewed and backed up; the installed review dialog and
later restart behavior also need direct screen verification.
