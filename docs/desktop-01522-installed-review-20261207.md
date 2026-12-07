# Desktop 0.152.2 installed review

2026-12-07. The 0.152.0 isolated installer displayed a black workbench because
its compiled Workbench wrapper omitted `ContextKeyExpr`. The corrected 0.152.1
workbench opened, but the managed Java setup failed when Windows tar decoded
the Korean user path passed to `-C`. Both candidates are withdrawn. The
0.152.2 package binds the compiled context expression and extracts archives
with a Unicode working directory, including a namespaced path for deeply
nested profiles.

The 0.152.2 installer was built from the pinned Code OSS distribution and
extension 0.302.1. It was installed at
`D:\Rocketbrain-CodeOSS\qa-install-01522-unicode` without changing the
registered user installation. Its isolation marker, product and extension
versions, and installed Workbench hash were checked. The package receipt and
actual files agree:

| Artifact | SHA-256 |
| --- | --- |
| `rocketbrain-0.302.1.vsix` (41 checked files) | `d08f87e8988c57df814a2c8ad55d1d2ce23c1f98f8e54c73dd77265fd1836963` |
| `RocketbrainDesktop-0.152.2-win32-x64-setup.exe` (219,069,343 bytes) | `eae0325f67b914e9831b2dbd440cd2acfc309d0f750284a14cf5bef80af18db1` |
| Installed Workbench | `c9f0bb3a5c13dedfa6bab41b2a517df9c28975e2e9468ad3ceacdca237afba4b` |

In an isolated short profile under the Korean Windows user directory, the
installed Import Settings screen opened and the managed Java setup button
installed Temurin 25.0.5.1, Eclipse JDT LS 1.63.0 and the Java debug adapter.
The bundled JDK ran `java -version`; the Java log reached `ServiceReady`.
With the same public Maven fixture and 1400 × 992 viewport used in IntelliJ,
Ctrl hover on `App.java`'s `greet` call showed an underlined link and method
popup. Ctrl+click opened `Greeter.java` line 4. The matching JDT definition
request returned a result in the installed app log. Exact-window private
records are listed in [the navigation review](java-navigation-paired-review.md).

The original IntelliJ call was at screen (1121,238); Rocketbrain placed it
at (975,255). Its narrower Project pane and different editor header still
break the same-position acceptance condition. The Project tree also selected
`App.java` on click but did not open it with Enter during this run. Functional
method navigation is observed, while canonical P0 paired acceptance remains
**0/322**. DataGrip's fresh reference profile reached `Manage Licenses`, so
no database Home or provider screen pair was accepted. The installed package
is a QA candidate and has not been published as a release.

Workbench tests passed 392/392, compiled registration checks 2/2, patch
pipeline checks 9/9, and Java provision cancellation and Unicode extraction
checks 6/6. The earlier full offline run (4,075 pass, 328 skipped, 0 failed)
predates these two runtime corrections; the next public CI run must cover the
new source. A deeply nested Java profile can still exceed the JDK's own
Windows path limit after successful extraction. That path is outside the
short profile used for the installed setup result.
