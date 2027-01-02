# Desktop 0.595.0: the limits of lists and the Git rows of Advanced Settings

Seventeen more rows of Settings > Advanced Settings work. They hold for Java and Database mode alike unless the table says otherwise, and start with the value that IntelliJ IDEA 2026.3 and DataGrip 2026.3 start with. What acts differently from 0.594.0 without anything being changed is marked with *.

## Lists

| Row | What it does |
| --- | --- |
| Maximum number of recent projects (50) | How many projects the list of the project widget and Home show. Projects in a group of Home stay there, however many there are. |
| Maximum number of recent files (50) * | Recent Files remembered 30 files before. |
| Maximum number of recent locations (25) * | Recent Locations kept 50 places before. |
| Maximum number of recent expressions (50) * | The debugger remembered 20 expressions before. |
| Duration of storing changes in Local History (5 days) | Days on which nothing changed do not count. What is over goes when a project is opened, and a new number counts from then on. |
| Temporary configurations limit (5) | A run configuration that was made by running something from its source goes when so many newer ones are there. A saved one stays. |
| Maximum amount of requests in HTTP Client requests log (50) | Java mode. |
| Code Vision: Minimum usages required to show inlay hints (0) | Java mode. From this number on the usages are written above Java code. With 0 it also says `no usages`. |
| Keep last selected search scope | Find in Files starts with the place that was searched last, also after a restart. |

## Run

- **Confirm rerun with process termination**: without it, a program that still runs is stopped and started again without a question. Who ticked Do not show this dialog in the future before finds the row off.

## Git

| Row | What it does |
| --- | --- |
| Use Safe Force Push | Force Push does nothing when the branch of the remote has commits that were never fetched (`--force-with-lease`). Without it, it takes the place of whatever is there (`--force`). Protected branches refuse both. |
| Do not show a warning when force pushing * | Force Push asks first, and says which branch loses what. Don't ask again in that question ticks this row. |
| Automatically open the 'Update Info' tab after updating the project * | After Update Project the received commits show in the Git window by themselves. |
| Do not run Git commit hooks | Commits are made with `--no-verify`. This also leaves out the hook that checks the message. |
| Use Windows certificate store | Git trusts the certificates that Windows trusts when it connects over HTTPS. Only on Windows, and also for Clone Repository. |
| Recursively clone submodules in the project | How the check box of Clone Repository starts. |
| Branch name cleanup symbol (`-`) * | In the windows that make or rename a branch, a blank or a sign that Git refuses becomes this sign while the name is typed. Several in a row become one. An empty symbol leaves them out. |

## Where Rocketbrain differs

- The wording of the question before Force Push is Rocketbrain's own.
- A symbol that Git refuses in a name, such as a blank, counts as `-`.
- Limits are whole numbers from 1 to 10,000, and Code Vision also takes 0.
- Other rows stay grey, among them: selecting all repositories for push, because the window pushes one repository; the limit of the "Too many results" warning; configurations that are pinned from the start; templates and source roots that do not fit in New; starting a build by itself while the application runs; highlighting ignored files; branch names in the list of recent projects; and what Git changes in a file when it is read from a commit.

## Not observed in the original

The rows, their places and the values they start with were read from the settings pages. What the values do was not tried there. In particular, it is not known whether the original cleans the name of a branch while it is typed or when the window closes, and whether the days of Local History count days without a change.

Use Windows certificate store was tested for the command that Git gets, not with a server whose certificate only Windows knows.

## Tests

- `test/advanced-settings-limits.test.js`: the limits, both ways of Force Push and the hooks with real repositories, the certificates and the names of branches.
- `test/desktop-git-settings.test.js`: the question before Force Push, Update Info and a new branch in the windows, in a browser.
- `test/desktop-advanced-settings.test.js`, `test/desktop-workbench.test.js`, `test/local-history-vscode.test.js`, `test/code-vision.test.js`, `test/desktop-find-window.test.js`: what each row stores, recent projects, days, usages and the scope.

## Installed build

This version is published together with 0.597.0. In the isolated installation of the [Windows x64 build 53267265770](https://github.com/Fenrindale/Rocketbrain/actions/runs/53267265770), with the Git of this computer, **21 checks** passed: the values of the page, the usages beside the code and from which number on they show, Force Push with its question, commits without the hooks, the received commits after Update Project, and the sign for a blank in the name of a branch.
