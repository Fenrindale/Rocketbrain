# DataGrip 2026.3 console and Data Sources observations (0.156.8)

Observed the installed Windows DataGrip 2026.3 UI using Craft Anything CLI and guarded exact-window input on the owned `RB Maria Page 01566` source. This is a layout and interaction record, not an implementation or live SQL test. No SQL was executed and no data source settings were saved.

## SQL console

The `console [RB Maria Page 01566]` tab places one compact toolbar directly under the tab strip. Left to right, hover labels are `Execute Ctrl+Enter`, `Explain Plan`, `Browse Query History Ctrl+Alt+E`, `View Parameters`, `Open Query Execution Settings...`, `In-Editor Results`, `Tx: Auto`, `Cancel Running Statements Ctrl+F2`, `Playground`, `Write, Explain, or Improve SQL with AI (Double Ctrl)`, and a right-aligned `<schema>` selector. The toolbar is part of the editor pane, not the Database Explorer header.

| Control | Observed popup and state |
| --- | --- |
| `Tx: Auto` | `Transaction Mode`: checked `Auto`, `Manual`. `Transaction Isolation`: checked `Database Default`, `Read Uncommitted`, `Read Committed`, `Repeatable Read`, `Serializable`. Footer describes auto-committed changes. |
| `Playground` | `File Resolve Mode`: `Script`, checked `Playground`. The footer explains a coherent sequence of statements. |
| `<schema>` | Current `rocketbrain_fixture` appears selected; `Non-Introspected` is a disabled section label, with `information_schema` listed below. The popup extends beyond the main window edge. |

Each menu was opened for observation and dismissed with Escape. The captures are under `research/captures/paired/original-maria-01568/console-toolbar/`, especially `tx-auto-overlay.png`, `playground-overlay.png`, `schema-overlay-expanded.png`, and the `hover-*-overlay.png` files.

## Data Sources and Drivers dialog

The original dialog has a narrow persistent left icon rail. From top to bottom, hover labels and resulting pages are:

| Rail control | Observed result |
| --- | --- |
| `Data Sources` | Source list and selected source settings. The owned source opens on `General`, with adjacent `Options`, `SSH/SSL`, `Schemas`, `Advanced` tabs. |
| `Data Source Templates` | Template list and a JetBrains Account login prompt. Login was not opened. |
| `Clouds` | Cloud source list; this installation displayed `No matches found`. |
| `Drivers` | Searchable driver catalog with `Complete Support` entries and details pane. |
| `DDL Mappings` | Mapping list with `+` and `No matches found` on this installation. |

The Data Sources list header has `Add Alt+Insert`, `Remove Delete`, `Duplicate Ctrl+D`, `Go to Driver Ctrl+B`, and `Move to Project`. The gear-shaped icon in this position is **Go to Driver**, not a list settings menu. Clicking it for the selected owned source opened `Drivers` with `MariaDB` selected, showing `General`, `Options`, `Advanced`, driver class, driver files, and URL templates. The selected source and driver pages can also be traversed with header `Back Ctrl+Alt+Left` and `Forward Ctrl+Alt+Right`; a direct rail switch from Drivers to DDL Mappings did not create a useful Back destination in the observed sequence. The help icon was visible in the dialog footer but was not opened.

Dialog captures are under `research/captures/paired/original-maria-01568/rail/`, especially `dialog-initial/before.png`, `hover-*-v2-overlay.png`, `templates-overlay.png`, `clouds-overlay.png`, `drivers-overlay.png`, `ddl-overlay.png`, `select-owned-source-overlay.png`, `go-to-driver-overlay.png`, `back-from-driver-overlay.png`, and `forward-to-driver-overlay.png`.

The exact-window guard verified `datagrip64.exe`, PID, process start, HWND, title, class, and rectangle before each input. Swing custom-drawn popup text was not exposed in the Craft UI tree, so the popup labels above were read from foreground screenshots; `PrintWindow` alone omits those overlays. Click outcomes above are visual observations only. No settings values were changed.
