# IntelliJ header gear popup source audit

Date: 2026-12-05. Base: `51c909be`. Scope: the IntelliJ-mode top header Settings gear only.

## Evidence boundary

- The existing [Craft Anything CLI observation](idea-view-settings-cli-followup-20261203.md) records a top gear popup with a `View Mode…` row and no submenu arrow. Its click destination was not observed. The corresponding [seven-gate record](idea-view-settings-seven-gate-20261203.json) marks the result, cancel, and persistence gates unobserved.
- [JetBrains menu and toolbar documentation](https://www.jetbrains.com/help/idea/customize-actions-menus-and-toolbars.html) describes general action placement. It does not identify this observed gear row's destination.
- No new input was sent to IntelliJ IDEA, DataGrip, or installed Rocketbrain for this change. The Windows session was not confirmed unlocked.

## Source result

| Gate | Source result | Status |
| --- | --- | --- |
| Header gear entry | Java-mode gear opens a two-row menu anchored below the gear. | Source tested; installed parity unknown |
| Settings row | Selecting Settings closes the menu and opens the existing Settings dialog. | Source tested; installed parity unknown |
| View Mode row | Visible as observed, with no invented submenu or command. Disabled until the original click result is captured. | Partial |
| Keyboard and dismissal | Initial focus moves to Settings; Escape closes and restores gear focus; outside click and a second gear click close the menu. | Source tested; original gear lifecycle unknown |
| DataGrip header | Remains the direct Settings action because there is no matching installed DataGrip gear observation. | Unobserved |

Verification: `node --test test/desktop-workbench.test.js` passed 254 tests; `node scripts/build.js` completed; `node scripts/check-p0-source-gap-audit.mjs` reported 46 selected screens, 13 present-bounded and 33 partial. Those checks measure source behavior, not installed UI equivalence.

Next observation: in the isolated original IntelliJ profile, activate the header gear `View Mode…` row and record the resulting UI, Escape/return focus, action result, and persistence. Then compare the same path in an installed Rocketbrain build before marking the gate complete.
