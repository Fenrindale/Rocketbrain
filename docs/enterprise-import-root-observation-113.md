# Enterprise Gradle import: Java root observation

Source-only check on the authorized local Enterprise checkout, 2026-12-05. The static review found 17 declared Gradle members, 15 with reviewed directories and build files, and 16 existing Java source roots. Two declared members are absent from this checkout. The checkout and its Git status were unchanged by the tests. No credential file, clone operation, product GUI or Craft input was used.

## Defect and change

The Clone continuation and direct import paths treated a JDT observation of every reviewed module plus **any one** source root as enough to report the import observation complete. If JDT reported 15 modules but only 15 of 16 reviewed Java roots, Clone continuation could be cleared while navigation in the remaining root was still unconfirmed.

`project-import-vscode.js` now compares each statically reviewed Java root with JDT's absolute source paths. Once the reviewed modules are observed, a missing Java root produces `source-roots-unobserved` with expected, observed and missing counts, a review warning, and a pending Clone continuation. An observation of every reviewed root can clear that pending record. The comparison also resolves Maven reactor members relative to their own module directories.

## Checks and limits

- The existing Enterprise checkout test replayed Clone → Trust → Gradle continuation with 15 reviewed modules: 15/16 Java roots stayed pending; 16/16 cleared the pending record. It ran 1/1 and verified unchanged Git status. Its JDT observation is a test double.
- The focused Gradle and project import tests ran 31/31. A direct import test covers all observed modules with missing source roots.
- A separate real JDT source shadow test on the same checkout ran 1/1: JDT returned all 16 source roots and resolved one method definition in its **same** source root. The 40 bounded lexical method-call candidates contained no cross-root candidate.

The checkout has no actual Java reference between two reviewed Gradle members. Some Gradle dependencies target absent members, so these tests cannot establish cross-module Ctrl+click or complete Gradle import. That verification needs an authorized checkout with the missing members and a concrete cross-module Java call, then paired input in the installed app after Windows unlock.
