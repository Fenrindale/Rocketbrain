# DataGrip 2026.3 official topic overlay

This deterministic index joins the existing JetBrains sitemap and recorded article-body triage to Rocketbrain requirement URLs. It does not assess installed-product behavior or implementation parity. The complete per-topic list is in the adjacent JSON file.

- Official HTML topics: **557**; previously recorded body reviews: **557**; index-only topics: **0**.
- Explicit full-article scope on a topic row: **498**; body-reviewed rows without a per-row scope field: **59**. The prior triage file claims full-article review for all 557 in aggregate.
- Topics with an exact direct requirement URL: **83**; without: **474**. An absent direct link does not mean a missing feature.
- Previously proposed supplemental screen pages: **25**; requirement reference URLs outside the 2026.3 HTML sitemap: **3**.

## Project triage categories

| Recorded body-review verdict | Topics |
| --- | ---: |
| documentation-only | 49 |
| existing-96-row | 172 |
| existing-gap-group | 160 |
| new-independent-flow | 75 |
| settings-vendor-plugin | 101 |

These are existing Rocketbrain triage categories, not sections supplied by the official sitemap.

## Additional screen review queue

These eight user-facing pages were triaged as independent flows, but were not included in the separate 25-page supplemental screen-candidate ledger. Their official article bodies were already reviewed. Inspect entry, dialog, cancellation, result, and persistence in the installed applications before accepting a screen contract. Existing P0 screen contracts were not reassessed by this overlay.

| Topic | Work group | Direct requirement IDs |
| --- | --- | --- |
| [Confirm Drop dialog](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html) | backlog-follow-up | — |
| [Menus and toolbars](https://www.jetbrains.com/help/datagrip/2026.3/customize-actions-menus-and-toolbars.html) | backlog-follow-up | — |
| [Project analysis](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html) | project-clone | — |
| [Scopes and file colors](https://www.jetbrains.com/help/datagrip/2026.3/configuring-scopes-and-file-colors.html) | settings-keymap | — |
| [Report connection issues](https://www.jetbrains.com/help/datagrip/2026.3/reporting-connection-issues.html) | connection-auth | — |
| [Database objects list in the database tree is not accurate](https://www.jetbrains.com/help/datagrip/2026.3/reporting-database-objects-list-in-the-database-tree-is-not-accurate.html) | schema-objects | — |
| [Generate code](https://www.jetbrains.com/help/datagrip/2026.3/generating-code.html) | backlog-follow-up | — |
| [Notifications](https://www.jetbrains.com/help/datagrip/2026.3/notifications.html) | backlog-follow-up | — |

## Rebuild and check

`node scripts/build-datagrip-official-topic-overlay-105.mjs --check` compares both files byte for byte. Add `--verify-live` to compare the current official sitemap URL set and SHA-256 with the saved source snapshot. The live check does not read article bodies or claim that current pages have unchanged text.
