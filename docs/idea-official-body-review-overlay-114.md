# IntelliJ 공식 본문 검토 0.114

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 585개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-114.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **625/1275**, 아직 검토 기록이 없는 주제는 **650개**다. 기존 요구사항 밖의 후보는 **4개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Alter the program's execution flow](https://www.jetbrains.com/help/idea/2026.3/altering-the-program-s-execution-flow.html) | IDEA-076, IDEA-080, IDEA-081 | Compare Frames context actions, breakpoint expression fields, Force Return/Throw and HotSwap outcomes. |
| [Analyze objects in the JVM heap](https://www.jetbrains.com/help/idea/2026.3/analyze-objects-in-the-jvm-heap.html) | IDEA-088 | Compare Memory tab, Load classes, class/instance drilldown and two-stop difference view. |
| [Analyze data flow](https://www.jetbrains.com/help/idea/2026.3/analyzing-data-flow.html) | IDEA-020 | Compare caret selection, to/from actions, scope dialog, result tree and export. |
| [Analyze duplicates](https://www.jetbrains.com/help/idea/2026.3/analyzing-duplicates.html) | IDEA-039 | Compare inspection configuration, duplicate scope/settings dialog and source navigation. |
| [Configure annotation processors](https://www.jetbrains.com/help/idea/2026.3/annotation-processors-support.html) | IDEA-050, IDEA-071 | Compare profile creation, module assignment, processor path/output controls and generated source roots. |
| [Merge, rebase, or cherry-pick to apply changes](https://www.jetbrains.com/help/idea/2026.3/apply-changes-from-one-branch-to-another.html) | IDEA-093 | Compare merge/rebase/cherry-pick entry, branch picker, options and conflict result. |
| [Artifacts reference](https://www.jetbrains.com/help/idea/2026.3/artifacts.html) | IDEA-071, IDEA-072 | Compare Artifacts page controls and type/layout/output fields; use the linked procedure for creation. |
| [Bookmarks](https://www.jetbrains.com/help/idea/2026.3/bookmarks.html) | IDEA-004; IDEA-CAND-114-001 | Compare line/project bookmark actions, mnemonic popup, tool window lists and branch switching. |
| [Change Class Signature dialog](https://www.jetbrains.com/help/idea/2026.3/change-class-signature-dialog.html) | IDEA-029, IDEA-033 | Compare parameter table, default/bound controls, Preview and applied type arguments. |
| [Change signature](https://www.jetbrains.com/help/idea/2026.3/change-signature.html) | IDEA-029, IDEA-033 | Compare inlay hint, Ctrl+F6 dialog, propagation options, preview and call-site edits. |
| [UML class diagrams](https://www.jetbrains.com/help/idea/2026.3/class-diagram.html) | IDEA-022 | Compare diagram entry, node/edge types, filters and source navigation. |
| [Coding assistance for REST development](https://www.jetbrains.com/help/idea/2026.3/coding-assistance-for-rest-development.html) | IDEA-065, IDEA-102 | Compare annotation quick fixes, MIME completion and linked HTTP Client entry. |
| [Commit and push changes to Git repository](https://www.jetbrains.com/help/idea/2026.3/commit-and-push-changes.html) | IDEA-090 | Compare Commit selections, partial-file staging, checks, Push dialog and Log/remote state. |
| [Commit](https://www.jetbrains.com/help/idea/2026.3/commit-dialog.html) | IDEA-090 | Compare Commit settings fields and visible checks when committing a change. |
| [Compare profiler snapshots](https://www.jetbrains.com/help/idea/2026.3/compare-profiler-snapshots.html) | IDEA-087 | Compare two-snapshot picker, baseline label and changed method metrics. |
| [Compare deployed files and folders with their local versions](https://www.jetbrains.com/help/idea/2026.3/comparing-deployed-files-and-folders-with-their-local-versions.html) | IDEA-111 | Compare Remote Host tree, remote/local compare actions, folder diff and synchronization controls. |
| [Compare file and folder versions using Diff viewer](https://www.jetbrains.com/help/idea/2026.3/comparing-file-versions.html) | IDEA-090 | Compare base/current and history comparison entries, revision picker and diff navigation. |
| [Compare files, folders, and text sources](https://www.jetbrains.com/help/idea/2026.3/comparing-files-and-folders.html) | IDEA-090 | Compare file/folder/text comparison menus, three-way view and editor/clipboard entry. |
| [Compile and build applications with IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/compiling-applications.html) | IDEA-071, IDEA-072 | Compare Recompile/Build/Rebuild actions, output paths, Build tool window and JAR packaging. |
| [Integration with application servers](https://www.jetbrains.com/help/idea/2026.3/configuring-and-managing-application-server-integration.html) | IDEA-068 | Compare plugin enablement, server Add dialog, installation path and run configuration picker. |
| [Content roots](https://www.jetbrains.com/help/idea/2026.3/content-roots.html) | IDEA-002, IDEA-071 | Compare Mark Directory as, Modules content-root toolbar, exclude patterns and package prefix. |
| [Create and open memory snapshots](https://www.jetbrains.com/help/idea/2026.3/create-a-memory-snapshot.html) | IDEA-088 | Compare capture action, Recent Snapshots, Open Snapshot file picker and storage folder. |
| [Create and open snapshots](https://www.jetbrains.com/help/idea/2026.3/create-a-profiling-report.html) | IDEA-087 | Compare run/attach actions, recording controls, Recent Snapshots and file location. |
| [Create custom inspections](https://www.jetbrains.com/help/idea/2026.3/creating-custom-inspections.html) | IDEA-021, IDEA-038 | Compare Add Custom Inspection flow, template editor, severity and matching diagnostic. |
| [Disable and suppress inspections](https://www.jetbrains.com/help/idea/2026.3/disabling-and-enabling-inspections.html) | IDEA-037, IDEA-038 | Compare profile checkbox, editor context action, suppression comment and highlighting-level control. |
| [Encapsulate fields](https://www.jetbrains.com/help/idea/2026.3/encapsulate-fields.html) | IDEA-025, IDEA-033; IDEA-CAND-114-002 | Compare field table, accessor options, Preview and updated Java usages. |
| [Troubleshooting problems with keyboard shortcuts](https://www.jetbrains.com/help/idea/2026.3/keyboard-shortcuts-troubleshooting.html) | IDEA-113 | Compare keymap search and actual keystroke behavior under the same Windows layout/context. |
| [Investigate changes in Git repository](https://www.jetbrains.com/help/idea/2026.3/investigate-changes.html) | IDEA-090 | Compare Log search, repository snapshot, file history, diff and Annotate actions. |
| [Make Static](https://www.jetbrains.com/help/idea/2026.3/make-method-static.html) | IDEA-028, IDEA-033; IDEA-CAND-114-003 | Compare Make Static dialog, instance-state handling, preview and caller edits. |
| [Manage Git branches](https://www.jetbrains.com/help/idea/2026.3/manage-branches.html) | IDEA-093 | Compare branch widget/pane, create/checkout dialogs, comparison and delete safeguards. |
| [IntelliJ IDEA keyboard shortcuts](https://www.jetbrains.com/help/idea/2026.3/mastering-keyboard-shortcuts.html) | IDEA-113 | Compare keymap selection/import/edit flows and shortcut hints in menus/search. |
| [Introduction to profiling](https://www.jetbrains.com/help/idea/2026.3/profiler-intro.html) | IDEA-087, IDEA-088 | Follow the linked capture and report procedures, then compare Profiler home tabs. |
| [Read the profiler snapshot](https://www.jetbrains.com/help/idea/2026.3/read-the-profiling-report.html) | IDEA-087 | Compare snapshot tabs, flame graph interaction, Call Tree filters and method metrics. |
| [Replace constructor with factory method](https://www.jetbrains.com/help/idea/2026.3/replace-constructor-with-factory-method.html) | IDEA-033, IDEA-034; IDEA-CAND-114-004 | Compare context action, inline factory name prompt and rewritten call sites. |
| [Resolve Git conflicts](https://www.jetbrains.com/help/idea/2026.3/resolve-conflicts.html) | IDEA-093 | Compare Conflicts dialog, three-pane merge controls, accept actions and final status. |
| [Tutorial: Test-driven development](https://www.jetbrains.com/help/idea/2026.3/tdd-with-intellij-idea.html) | IDEA-042, IDEA-084, IDEA-085 | Reproduce tutorial project wizard, test creation, gutter run, failure view and rerun. |
| [Testing](https://www.jetbrains.com/help/idea/2026.3/tests-in-ide.html) | IDEA-084, IDEA-085, IDEA-086 | Review linked procedure bodies and compare test run/debug/results/coverage UI. |
| [Undo changes in Git repository](https://www.jetbrains.com/help/idea/2026.3/undo-changes.html) | IDEA-090 | Compare Rollback/Unstage/Undo Commit entries, confirmation dialogs and resulting status. |
| [Artifacts](https://www.jetbrains.com/help/idea/2026.3/working-with-artifacts.html) | IDEA-071, IDEA-072 | Compare artifact creation wizard, layout editor, Build Artifacts menu and generated file. |
| [Version control](https://www.jetbrains.com/help/idea/2026.3/version-control-integration.html) | IDEA-090, IDEA-095 | Compare the linked concrete Git and code-review procedures in their own pages. |

## 신규 요구사항 후보

- IDEA-CAND-114-001: Editor and project bookmarks with mnemonic and lists ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/bookmarks.html))
- IDEA-CAND-114-002: Encapsulate Java fields and rewrite accessors ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/encapsulate-fields.html))
- IDEA-CAND-114-003: Make Java method or inner class static with usage updates ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/make-method-static.html))
- IDEA-CAND-114-004: Replace Java constructor with factory method ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/replace-constructor-with-factory-method.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

빌드·아티팩트, Java 리팩터링, 정적 분석, 디버거·프로파일러, Git 변경 검토의 화면 입력·결과를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-114.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
