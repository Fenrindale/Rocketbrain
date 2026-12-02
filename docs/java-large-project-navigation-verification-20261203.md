# Java navigation in a large private project

On 2026-12-03, the installed Rocketbrain 0.37.0 build was opened with an isolated profile against a shallow, ignored local copy of a GitHub Enterprise Java project. The checkout contained 5,015 tracked Java files. The configured credential helper completed the clone without an interactive prompt; no credentials or remote address were copied into this document.

The Java engine reached its ready state. In one Java source file, the definition provider returned an existing project source file for a method call in another file. Ctrl+hover displayed a definition link, and Ctrl+click opened that declaration. The caller file hash was unchanged. A separate JDK method call also resolved and opened its JDK source through Ctrl+click.

The first project method click probes failed because the test pointer landed away from the method. A post-click definition request at that misplaced caret returned no target. The editor line position, scroll offset, view zones, and CodeLens count remained stable during the hover sequence. Recomputing the pointer from the line element immediately before clicking navigated on the first Ctrl+click. The installed click test now uses the line element for its vertical coordinate.

This verifies one JDK call and one project-owned call across source files. It does not establish navigation coverage across all modules or symbols. Detailed fixture files and captures remain in ignored local research data.

## Desktop 0.38.0 follow-up

The separately installed 0.38.0 build opened the same isolated large project. Four project-owned method calls in four distinct source packages passed Ctrl+hover link display and first Ctrl+click navigation to their expected declarations; all four caller files kept their original hashes. One JDK method call also passed Ctrl+hover and Ctrl+click into JDK source without changing the caller file. These are five individual navigation checks, not coverage of every reference.

The larger candidate sweep completed 31 project-owned candidates: four direct-click passes and 27 cases where the definition provider did not return the candidate generator's expected file, so those 27 were not clicked. A subsequent caret probe did not answer within 20 seconds; the sweep exited with code 1. Static checks of three unmatched candidates found a call expression and a plausible nearby declaration, but the probe did not retain the provider's actual targets or distinguish an incorrect expected file from an engine miss. The 27 cases remain unclassified. The JDK click ran in a separate successful process. Raw project paths, source, remote address, and detailed captures remain in ignored local test data.
