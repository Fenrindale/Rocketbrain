# Gradle source-only index: custom Java folders

When Gradle model import fails, Rocketbrain can create a separate JDT project in app storage for source navigation. The review now includes physical `src/<name>/java` folders beneath reviewed Gradle modules, in addition to the conventional `main` and `test` Java roots. This follows [Gradle's custom source-set directory convention](https://docs.gradle.org/current/userguide/java_testing.html#sec:configuring_java_integration_tests), but the directory alone does not prove that a build declares the source set.

The review skips excluded names and redirected folders, deduplicates roots, limits each module's `src` scan to 256 entries and the total index to 100 roots, and invalidates an earlier plan when physical roots change. It writes Eclipse metadata only to Rocketbrain app storage. The dialog labels extra folders as candidates; Gradle membership, dependencies, build outputs and full model import remain unverified.

Verification on synthetic Gradle projects: 10 static safety tests passed. A separate real JDT LS run reported all four conventional and custom source roots and resolved a method declaration from each of two custom roots, as well as the existing conventional cross-root call. The original tree hash snapshot did not change. A read-only review of the authorized large private checkout found 16 conventional Java roots and zero additional custom candidates, so this change did not expand navigation coverage for that checkout. Its two missing declared modules remain unclassified by the available local Git metadata.

No installed Rocketbrain Ctrl+click or original IntelliJ interaction was exercised in this review.
