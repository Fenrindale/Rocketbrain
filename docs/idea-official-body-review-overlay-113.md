# IntelliJ 공식 본문 검토 0.113

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 545개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-113.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **585/1275**, 아직 검토 기록이 없는 주제는 **690개**다. 기존 요구사항 밖의 후보는 **6개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Modules](https://www.jetbrains.com/help/idea/2026.3/creating-and-managing-modules.html) | IDEA-002, IDEA-071 | Compare New Module wizard fields, module creation, grouping and Project Structure result. |
| [Module dependencies](https://www.jetbrains.com/help/idea/2026.3/working-with-module-dependencies.html) | IDEA-023, IDEA-071 | Compare Dependencies tab, add/remove, ordering, scope selector and classpath effect. |
| [Unload modules](https://www.jetbrains.com/help/idea/2026.3/unloading-modules.html) | IDEA-002, IDEA-071 | Compare unload action, unloaded indicator, auto-load setting and reloading. |
| [Create JAR from modules dialog](https://www.jetbrains.com/help/idea/2026.3/create-jar-from-modules-dialog.html) | IDEA-071, IDEA-072; IDEA-CAND-113-001 | Compare the artifact wizard fields and generated JAR configuration. |
| [Module Dependency Diagrams](https://www.jetbrains.com/help/idea/2026.3/module-dependency-diagram.html) | IDEA-023 | Compare diagram entry, dependency edges, filters, cycles and node-to-source navigation. |
| [Specify Dependency Analysis Scope dialog](https://www.jetbrains.com/help/idea/2026.3/specify-dependency-analysis-scope-dialog.html) | IDEA-023 | Compare scope dialog choices and the resulting analysis set. |
| [Publish a Java library to a Maven repository](https://www.jetbrains.com/help/idea/2026.3/add-a-gradle-library-to-the-maven-repository.html) | IDEA-069, IDEA-070; IDEA-CAND-113-002 | Compare published artifact setup, Gradle task tree and resulting Maven coordinates. |
| [Profile Maven goals](https://www.jetbrains.com/help/idea/2026.3/profile-maven-goals.html) | IDEA-069, IDEA-087 | Compare goal context action, temporary configuration, profiler output and Save flow. |
| [Version control integration support](https://www.jetbrains.com/help/idea/2026.3/enabling-version-control.html) | IDEA-090 | Compare enable-integration action, directory mappings and unregistered-root prompt. |
| [Git](https://www.jetbrains.com/help/idea/2026.3/using-git-integration.html) | IDEA-090, IDEA-093 | Compare Git menu, tool window tabs and common remote/changes/history actions. |
| [Tutorial: Getting started with Git in IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/working-with-git-tutorial.html) | IDEA-090, IDEA-093, IDEA-095 | Reproduce the tutorial sequence with the same project inputs and compare visible dialogs/results. |
| [Use Git worktrees](https://www.jetbrains.com/help/idea/2026.3/use-git-worktrees.html) | IDEA-094 | Compare Worktrees tab, create/switch actions, project setup copy and per-worktree indicator. |
| [Confirmation](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-confirmation.html) | IDEA-090, IDEA-113 | Compare Confirmation settings controls and resulting prompts on file changes. |
| [Changelists](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-changelist-conflicts.html) | IDEA-091 | Compare Changelists settings and cross-changelist edit prompt. |
| [Log](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-log.html) | IDEA-090 | Compare Log settings and resulting Git Log columns/graph behavior. |
| [Main version control shortcuts](https://www.jetbrains.com/help/idea/2026.3/main-version-control-shortcuts.html) | IDEA-090, IDEA-113 | Compare each documented Windows shortcut in editor, Project and Git tool-window contexts. |
| [GitHub](https://www.jetbrains.com/help/idea/2026.3/github.html) | IDEA-095 | Review the linked account setup and hosted-project bodies, then compare the actual GitHub menu and pull request flow. |
| [GitLab](https://www.jetbrains.com/help/idea/2026.3/gitlab.html) | IDEA-095 | Review the linked account setup and hosted-project bodies, then compare the actual GitLab menu and merge request flow. |
| [Create and merge GitHub pull requests](https://www.jetbrains.com/help/idea/2026.3/create-and-merge-github-pull-requests.html) | IDEA-095 | Compare creation dialog, details/feedback panels and merge/close controls. |
| [Create and merge GitLab merge requests](https://www.jetbrains.com/help/idea/2026.3/create-and-merge-gitlab-merge-requests.html) | IDEA-095 | Compare creation dialog, details/feedback panels and merge/close controls. |
| [Review incoming GitHub pull requests](https://www.jetbrains.com/help/idea/2026.3/work-with-github-pull-requests.html) | IDEA-095 | Compare filter/sort, overview/timeline, viewed markers, comments, worktree review and merge/close. |
| [Review incoming GitLab merge requests](https://www.jetbrains.com/help/idea/2026.3/work-with-gitlab-merge-requests.html) | IDEA-095 | Compare tool-window entry, filter, timeline, viewed markers, feedback, worktree review and merge/close. |
| [GitHub Actions](https://www.jetbrains.com/help/idea/2026.3/github-actions.html) | IDEA-041, IDEA-095; IDEA-CAND-113-003 | Compare workflow recognition, completion, validation, navigation and Advanced Settings toggle. |
| [GitLab CI/CD](https://www.jetbrains.com/help/idea/2026.3/gitlab-ci-cd.html) | IDEA-041, IDEA-095; IDEA-CAND-113-004 | Compare CI YAML recognition, variable expressions, shell injection, completion, navigation and inspections. |
| [Edit Git project history](https://www.jetbrains.com/help/idea/2026.3/edit-project-history.html) | IDEA-090, IDEA-093 | Compare Log context menu, reword/amend/squash/drop dialogs and resulting history. |
| [Add files to Git and track changes](https://www.jetbrains.com/help/idea/2026.3/adding-files-to-version-control.html) | IDEA-090 | Compare Unversioned Files, Add to VCS shortcut/context menu, status colors and editor gutter. |
| [Code style and formatting](https://www.jetbrains.com/help/idea/2026.3/code-style.html) | IDEA-010 | Compare Code Style entry and format/rearrange result on the same source. |
| [Rearrange code](https://www.jetbrains.com/help/idea/2026.3/rearrange-code.html) | IDEA-010 | Compare Arrangement rules, preview, editor action and resulting Java member order. |
| [Java annotations](https://www.jetbrains.com/help/idea/2026.3/annotating-source-code.html) | IDEA-036, IDEA-038, IDEA-050 | Compare annotation quick documentation, nullability diagnostics, inferred/external annotation actions. |
| [Hard-coded string literals](https://www.jetbrains.com/help/idea/2026.3/hard-coded-string-literals.html) | IDEA-037, IDEA-038; IDEA-CAND-113-005 | Compare inspection highlight, i18n intention/dialog, generated properties entry and ignore action. |
| [Generate custom code constructs using live templates](https://www.jetbrains.com/help/idea/2026.3/generate-custom-code-constructs-using-live-templates.html) | IDEA-009 | Compare abbreviation expansion, suggestion popup, variable tab order and custom template editor. |
| [Java Scratch run configuration](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-java-scratch.html) | IDEA-049, IDEA-073 | Compare Java Scratch configuration fields, run/debug buttons and output. |
| [Spring Boot REST API tutorial, part 3: Upload and download files](https://www.jetbrains.com/help/idea/2026.3/spring-boot-tutorial-file-upload-download.html) | IDEA-051, IDEA-065 | Reproduce the tutorial project edits, run controls, HTTP/browser upload and downloaded response. |
| [Spring Boot REST API tutorial, part 4: Store data in H2 and package a JAR](https://www.jetbrains.com/help/idea/2026.3/spring-boot-tutorial-h2-database-jar.html) | IDEA-051, IDEA-059, IDEA-072 | Compare datasource edits, repository code assistance, build task, artifact and external JAR run. |
| [Tutorial: Build a Spring Boot REST API](https://www.jetbrains.com/help/idea/2026.3/spring-boot-rest-api-tutorial.html) | IDEA-051, IDEA-065 | Compare Initializr wizard and each linked project/run/endpoint flow; index page alone is not a parity result. |
| [Contexts and Dependency Injection (CDI)](https://www.jetbrains.com/help/idea/2026.3/context-and-dependency-injection-cdi.html) | IDEA-068 | Compare CDI plugin, new-project/module support, bean navigation and injection diagnostics. |
| [Run/Debug Configuration: Tomcat Server](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-tomcat-server.html) | IDEA-068, IDEA-073, IDEA-075 | Compare Local/Remote tabs, deployment picker, log/coverage/startup fields and launch result. |
| [Application server run configurations](https://www.jetbrains.com/help/idea/2026.3/creating-run-debug-configuration-for-application-server.html) | IDEA-068, IDEA-073 | Compare server-type picker, Local/Remote flow, deployment, URL and debugger attach. |
| [Run/Debug Configuration: JBoss Server](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-jboss-server.html) | IDEA-068, IDEA-073, IDEA-075 | Compare Local/Remote configuration tabs, deployment and debug attach. |
| [Agentic debugging](https://www.jetbrains.com/help/idea/2026.3/agentic-debugging.html) | IDEA-075, IDEA-080, IDEA-117; IDEA-CAND-113-006 | Compare plugin/settings route, exposed tools, router/skill mode and visible breakpoint/step/evaluation state. |

## 신규 요구사항 후보

- IDEA-CAND-113-001: JAR artifact wizard from modules with dependencies ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/create-jar-from-modules-dialog.html))
- IDEA-CAND-113-002: Publish Gradle Java library to Maven repository ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/add-a-gradle-library-to-the-maven-repository.html))
- IDEA-CAND-113-003: GitHub Actions workflow and action-file editing assistance ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/github-actions.html))
- IDEA-CAND-113-004: GitLab CI configuration editing assistance ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/gitlab-ci-cd.html))
- IDEA-CAND-113-005: Internationalize hard-coded Java string literals ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/hard-coded-string-literals.html))
- IDEA-CAND-113-006: Agent-driven debugger session through MCP toolset ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/agentic-debugging.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

모듈 설정, Git 작업 및 리뷰, Java 편집, Spring 튜토리얼, 애플리케이션 서버 구성과 MCP 디버깅의 화면 입력·결과를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-113.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
