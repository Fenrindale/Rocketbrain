# IntelliJ 공식 본문 검토 0.106

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 325개와 겹치지 않는 **20개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-106.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **345/1275**, 아직 검토 기록이 없는 주제는 **930개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Extract method](https://www.jetbrains.com/help/idea/2026.3/extract-method.html) | IDEA-026, IDEA-033 | Compare selection, dialog or in-editor preview, multi-output refusal, cancel and undo. |
| [Move and copy refactorings](https://www.jetbrains.com/help/idea/2026.3/move-refactorings.html) | IDEA-028, IDEA-033 | Observe copy and each move dialog, preview, conflict, cancellation and reference changes. |
| [Rename refactorings](https://www.jetbrains.com/help/idea/2026.3/rename-refactorings.html) | IDEA-024, IDEA-033 | Compare inline and dialog paths, package or module warning, preview exclusions, cancel and undo. |
| [Code refactoring](https://www.jetbrains.com/help/idea/2026.3/refactoring-source-code.html) | IDEA-033 | Compare available action list, preview placement, excluded usage, conflict dialog, Apply and Cancel. |
| [Create new method](https://www.jetbrains.com/help/idea/2026.3/create-new-method.html) | IDEA-022, IDEA-035 | Treat this as plugin-conditional; observe the dialog only when the UML feature is available. |
| [Convert to Instance Method](https://www.jetbrains.com/help/idea/2026.3/convert-to-instance-method.html) | IDEA-028, IDEA-033 | Compare eligibility rejection, owner selection, preview, changed call sites and cancellation. |
| [Breakpoints](https://www.jetbrains.com/help/idea/2026.3/using-breakpoints.html) | IDEA-076, IDEA-077, IDEA-078 | Observe gutter modifier icons, typed Add dialog, condition popup, breakpoint persistence and each hit outcome. |
| [Debug tool window](https://www.jetbrains.com/help/idea/2026.3/debug-tool-window.html) | IDEA-075, IDEA-080 | Compare session tab placement, tab layout and restore, action toolbar, focus and session close. |
| [Start the debugger session](https://www.jetbrains.com/help/idea/2026.3/starting-the-debugger-session.html) | IDEA-073, IDEA-075 | Compare gutter popup, temporary configuration, run widget picker and stop/pause results. |
| [Debugger settings](https://www.jetbrains.com/help/idea/2026.3/settings-debugger.html) | IDEA-075, IDEA-076 | Compare settings hierarchy, defaults, Apply/Cancel and resulting debugger behavior. |
| [Run/debug configuration: Application](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-java-application.html) | IDEA-073, IDEA-074 | Compare field order, Modify options, environment dialog, prelaunch list, validation and persistence. |
| [Projects](https://www.jetbrains.com/help/idea/2026.3/creating-and-managing-projects.html) | IDEA-071 | Compare .ipr open, project format transition, files created, cancellation and reopen. |
| [Gradle JVM selection](https://www.jetbrains.com/help/idea/2026.3/gradle-jvm-selection.html) | IDEA-042, IDEA-070 | Compare JVM selection precedence for new, existing and linked modules, plus invalid JDK handling. |
| [Gradle projects](https://www.jetbrains.com/help/idea/2026.3/work-with-gradle-projects.html) | IDEA-070, IDEA-071, IDEA-072 | Compare unlink popup, orphan module recovery, sync status, source sets and composite-build UI. |
| [Maven](https://www.jetbrains.com/help/idea/2026.3/maven-support.html) | IDEA-069, IDEA-071 | Compare POM selection, Open as Project prompt, .mvn/maven.config setting, import errors and module addition. |
| [Maven refactorings](https://www.jetbrains.com/help/idea/2026.3/maven-refactorings.html) | IDEA-069, IDEA-033 | Compare target POM choice, generated XML, multiple-use review, cancel and undo. |
| [Code completion](https://www.jetbrains.com/help/idea/2026.3/auto-completing-code.html) | IDEA-007, IDEA-011 | Compare popup row layout, repeated invocation, filter/rank, acceptance keys, cancel and auto-import. |
| [Implement methods of an interface or abstract class](https://www.jetbrains.com/help/idea/2026.3/implementing-methods-of-an-interface.html) | IDEA-035 | Compare three entry routes, method list exclusions, multiselect, JavaDoc, Cancel and generated body. |
| [Override methods of a superclass](https://www.jetbrains.com/help/idea/2026.3/overriding-methods-of-a-superclass.html) | IDEA-035 | Compare popup list, inherited-method filtering, multiselect, Cancel and generated body. |
| [Code coverage](https://www.jetbrains.com/help/idea/2026.3/code-coverage.html) | IDEA-086 | Compare suite picker, runner-dependent gutter popup, per-test toggle, result navigation and report output. |

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 20개 모두 **0**이다.

메서드 추출의 다중 출력 제한, 이동 대상별 대화창, 중단점 종류별 진입점, Gradle JVM 선택 순서, Maven POM 열기, 테스트별 커버리지의 JUnit/TestNG 및 러너 조건은 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-106.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
