# DataGrip isolated start: reference observation

2026-12-07. DataGrip 2026.3 was started with fresh settings, cache, plugins
and log paths and an empty public `datagrip-empty-152` project. Craft Anything
CLI read the exact trust dialog in clean-room mode; the screenshot and UI
record are kept outside Git in `research/captures/paired/dg-trust-001`.

The `Trust and Open Project` dialog was 637 × 233 pixels. It offered `Trust
Project`, `Preview in Safe Mode` and `Don't Open`. `Trust all projects in
'datagrip-empty-152' folder` was unchecked. `Add IDE and 'datagrip-project'
folders to the Microsoft Defender exclusions list` was checked by default.
The observation helper sent **no input** to this dialog. Before the planned
exclusion checkbox change, the trust HWND disappeared and a `Manage Licenses`
dialog became the only titled DataGrip window. The isolated process later
exited. The license dialog was not captured because it could contain account
details.

No DataGrip Home, provider setup or Rocketbrain installed action was observed
in this run. No provider or P0 pair is accepted. The next reference run must
use a usable isolated license state, explicitly leave the Defender exclusion
disabled, and record the Home and data source entry paths.
