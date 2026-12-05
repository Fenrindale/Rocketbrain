# Enterprise Clone import review notice

Source-only follow-up on 2026-12-05. The authorized local Enterprise checkout was reused without a network clone or credential access. Windows remained locked, so neither the original IntelliJ interface nor the installed Rocketbrain interface received input in this round.

## Observed gap

The Java importer already distinguished a reviewed Gradle module observation from an incomplete Java source-root observation. For the existing checkout, static review found 15 available reviewed modules and 16 Java source roots. A test observation of all 15 modules with 15 of 16 roots returns `source-roots-unobserved`. `rocketbrain.openClonedProject` previously reduced this result to `review-required` alone. The Clone UI then said no new module had been confirmed, even though all 15 reviewed modules were observed. An `existing-observation` result, which means no new JDT project component appeared during the attempt, was also indistinguishable from other review results.

The Clone handoff now forwards only validated module and Java-root counts and a fixed no-new-component flag. It discards arbitrary paths and diagnostic strings. The Clone review notice reports `15/15 reviewed Java modules` and `15/16 reviewed Java source roots` and separately states when no new JDT project component was observed during this attempt. Other review results use a general notice without claiming zero modules.

## Checks and limits

- The authorized checkout integration test passed 1/1. It replayed Clone → Trust → Gradle continuation with test-double JDT observations, kept the pending import at 15/16 Java roots, cleared it at 16/16, and confirmed the checkout Git status was unchanged.
- The Clone command tests passed 40/40, including count forwarding, inconsistent-count rejection, and diagnostic redaction. The focused Workbench test passed 1/1 against the exact notice text. The extension source build passed.
- This round did not run the installed UI, a live JDT import, or original IntelliJ input. The checkout still lacks two declared Gradle members and a cross-module Java call; full import and cross-module Ctrl+click remain unverified. The [earlier Java root observation](enterprise-import-root-observation-113.md) records the separate real JDT same-root result.
