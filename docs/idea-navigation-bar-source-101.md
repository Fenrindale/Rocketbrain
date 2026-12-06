# IntelliJ Navigation Bar: source contract and Rocketbrain slice

## Observed reference

JetBrains' IntelliJ IDEA 2026.3 [user interface guide](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html) states that the Navigation Bar is shown **In Status Bar** by default. Its `View > Appearance > Navigation Bar` menu also offers **Top** and **Don't show**. `Alt+Home` focuses it. The guide describes project traversal, file opening, and jumping to code elements in the active file.

This is a documentation observation. No original-application input was collected for this slice because the Windows desktop remained locked pending the user's unlock notice. The exact original segment popup layout, sibling choices, and keyboard behavior after focus remain unobserved.

## Implemented behavior

- The workbench owns a separate Navigation Bar. The View menu changes its placement and persists the choice per local profile. Code OSS editor breadcrumbs remain independent.
- Java mode displays workspace, directory, and file segments. A document symbol provider adds the nested symbols containing the caret when available. Active-editor, cursor, model, and workspace changes refresh the path.
- Project and directory segments reveal their target in Rocketbrain's visible Project tree, switching that tree to Project view if the selected scope omits the path. The file segment opens the file; symbol segments move the caret to the declaration. `Alt+Home` focuses the first segment. Left and right arrows move between segments, and Escape returns focus to the editor.
- The Top choice increases the native title bar height by 26 pixels, including when Main Menu is displayed above the toolbar. DataGrip mode does not display this IntelliJ Navigation Bar.

## Verification boundary

`test/desktop-workbench.test.js` checks View menu labels and state, persistence, actual DOM placement, focus, and project/directory/file/symbol actions. `test/project-tree.test.js` and `test/project-window.test.js` check visible Project tree reveal. `test/desktop-keyboard-defaults.test.js` checks the Windows binding in both source and compiled keyboard profiles. Installed-app pointer and key input, including comparison against the original popup, remain pending an unlocked desktop.
