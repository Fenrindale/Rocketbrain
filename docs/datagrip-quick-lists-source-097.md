# DataGrip Quick Lists: source contract and Rocketbrain implementation

## Source evidence

- [DataGrip 2026.3 Quick Lists settings](https://www.jetbrains.com/help/datagrip/2026.3/settings-quick-lists.html): the Settings page creates named lists, accepts a description, inserts actions and separators, removes and reorders entries, and assigns a popup choice its displayed number or letter. The page documents `Alt+Insert`, `Alt+Delete`, `Alt+U`, and `Alt+D` for editing.
- [Customize DataGrip actions, menus, and toolbars](https://www.jetbrains.com/help/datagrip/customize-actions-menus-and-toolbars.html): the page route is **Settings → Appearance & Behavior → Quick Lists**. The list's invocation shortcut is assigned under **Settings → Keymap → Quick Lists**.
- The existing [Craft settings capture](idea-settings-cli-observation-20261203.md) observed **Quick Lists** as a Keymap category, but did not open the original Quick Lists settings page or invoke its popup.

No original application code, assets, or binaries were used. The original installation was locked while this work was performed, so visual placement and input behavior remain unverified against the installed DataGrip build.

## Implemented flow

- The Rocketbrain Settings tree has **Appearance & Behavior → Quick Lists** in Java and Database modes. Lists have name and description fields. The action picker searches registered host commands; entries and separators can be inserted, removed, and moved with buttons or the documented `Alt` keys.
- **Apply** persists the draft in the application-scoped user setting `rocketbrain.workbench.quickLists`. **Cancel** discards it. Reopening Settings reloads the applied value. Invalid or duplicate list names stop Apply.
- Each applied list registers a host command under `rocketbrain.quickList.open.<list-id>`. It appears under **Keymap → Quick Lists**, where the existing shortcut editor stores the user binding. Invoking the command opens a numbered popup; the user can click an action, press its number or letter, navigate with arrows and Enter, or cancel with Escape.
- Removing a list also unregisters its command. If the list has a custom shortcut, the shortcut must be removed in Keymap and applied before deleting the list; this prevents an orphaned binding.

## Verification boundary

The workbench behavior suite covers creation, action selection, separator ordering, Apply/Cancel, command registration and removal, Keymap shortcut assignment, popup invocation, numbered execution, and Escape. The source-level build and publication audit are separate checks. Installed application layout and the original popup's exact geometry have not been compared in this cycle. The implementation limits a list to 36 entries and a profile to 32 lists; the public source pages do not specify those bounds. Search Everywhere invocation by list name is not yet implemented.
