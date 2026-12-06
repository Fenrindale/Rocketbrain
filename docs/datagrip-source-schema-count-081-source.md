# DataGrip source schema count: 0.81 source slice

The preserved DataGrip 2026.3 paired screen shows `1 of 3` immediately after the active data-source name as a distinct small badge. A help bubble points to it and says “Click here to display other schemas.” The source capture is `research/captures/datagrip-live-pair-0420/f4-rb-pair-table/after-0.png` in the main workspace (SHA-256 `1eec3357ffa4c6cc8d535e2d78c65f81ea00d07e9908a62cba31bc01f900fe09`). The original interaction after clicking the badge was not preserved.

The pinned Code OSS `TreeRenderer` now creates a real button for the active Rocketbrain database source when its description is `N of M` and the inline schema action is available. It displays the count beside the source name, hides the duplicate hover icon, and passes the exact tree item handle to the existing schema command. Mouse, pointer, double-click, and Enter/Space events on the badge stay off the tree row. The row still has no command and retains its normal select and expand behavior. An inactive source retains Connect and its normal description.

The source and compiled Code OSS patches are pinned to the same upstream build. Focused checks passed: 28 tree/context/desktop tests, transformation and parse of the pinned source renderer, and full patch plus parse of the original compiled workbench bundle. The compiled test output included the new button and SHA-256 `159ebd24e84a96b82efc7bd02938d663453f3e3201598001240ed117636ffe13`.

Windows remained locked during this slice, so the installed app was not clicked. The original popup placement, focus behavior, and final outcome also remain unobserved. This is a source implementation with test evidence, not an installed DataGrip parity claim.
