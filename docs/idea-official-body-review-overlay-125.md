# IntelliJ 공식 본문 검토 0.125

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 1025개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-125.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **1065/1275**, 아직 검토 기록이 없는 주제는 **210개**다. 기존 요구사항 밖의 후보는 **1개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Akka support](https://www.jetbrains.com/help/idea/2026.3/akka-support.html) | IDEA-046, IDEA-114 | Compare dependency gate, inspection highlights and intention popup. |
| [Build tools glossary](https://www.jetbrains.com/help/idea/2026.3/buildtools-glossary.html) | IDEA-069, IDEA-070 | Use concrete Maven/Gradle/sbt workflows for UI verification. |
| [Change Signature for Scala](https://www.jetbrains.com/help/idea/2026.3/change-signature-for-scala.html) | IDEA-046, IDEA-029 | Compare dialog fields, override/call conflicts and edit result. |
| [Choose Servlet Class](https://www.jetbrains.com/help/idea/2026.3/choose-servlet-class.html) | IDEA-068 | Compare two-tab picker, filtering and selected class. |
| [Code Style. Velocity](https://www.jetbrains.com/help/idea/2026.3/code-style-velocity.html) | IDEA-010, IDEA-114 | Compare settings page, Set from menu, Reset and formatted file. |
| [Work with Groovy code in the editor](https://www.jetbrains.com/help/idea/2026.3/coding-assistance-in-groovy.html) | IDEA-047, IDEA-037 | Compare completion popup, intention list, inspection settings and result. |
| [Compile and build Scala projects](https://www.jetbrains.com/help/idea/2026.3/compile-and-build-scala-projects.html) | IDEA-046, IDEA-072 | Compare compiler settings, sbt delegate toggle and Build tool window. |
| [Tutorial: Create your first Kotlin application](https://www.jetbrains.com/help/idea/2026.3/create-your-first-kotlin-app.html) | IDEA-044, IDEA-071 | Compare wizard, JDK download branch, gutter run, artifact dialog and output. |
| [EJB](https://www.jetbrains.com/help/idea/2026.3/ejb.html) | IDEA-068, IDEA-114 | Compare plugin availability only; do not infer installed feature parity. |
| [Exposed](https://www.jetbrains.com/help/idea/2026.3/exposed.html) | IDEA-061, IDEA-105, IDEA-114; IDEA-CAND-125-001 | Compare SQL resolution scope, Ctrl+click/Select in Database View and generated code. |
| [Extract trait in Scala](https://www.jetbrains.com/help/idea/2026.3/extract-trait-in-scala.html) | IDEA-046, IDEA-031 | Compare dialog member list, abstract toggle, preview and resulting source. |
| [Get started with Kotlin](https://www.jetbrains.com/help/idea/2026.3/get-started-with-kotlin.html) | IDEA-043, IDEA-044, IDEA-071 | Compare plugin state, wizard, add-support prompt and conversion dialog. |
| [Get started with Scala](https://www.jetbrains.com/help/idea/2026.3/get-started-with-scala.html) | IDEA-046, IDEA-071 | Compare wizard SDK picker, Scala 3 checkbox, sbt branch and import result. |
| [Getting started with Groovy and Java 11 project](https://www.jetbrains.com/help/idea/2026.3/getting-started-with-groovy-java-9-project.html) | IDEA-047, IDEA-071 | Compare wizard, New menu, run config and Modules library dialog. |
| [Run, debug, and test Groovy](https://www.jetbrains.com/help/idea/2026.3/getting-started-with-groovy.html) | IDEA-047, IDEA-084 | Compare new/existing branches, SDK popup, gutter run and test creation. |
| [Play Framework](https://www.jetbrains.com/help/idea/2026.3/getting-started-with-play-framework.html) | IDEA-046, IDEA-071, IDEA-114 | Compare plugin compatibility first, then wizard/import/run config only if available. |
| [Getting Started with Lightbend Project Starter](https://www.jetbrains.com/help/idea/2026.3/getting-started-with-typesafe-activator.html) | IDEA-046, IDEA-071 | Compare starter entry against current New Project wizard. |
| [Grails](https://www.jetbrains.com/help/idea/2026.3/grails.html) | IDEA-047, IDEA-114 | Compare plugin availability only; do not infer installed feature parity. |
| [Groovy](https://www.jetbrains.com/help/idea/2026.3/groovy.html) | IDEA-047, IDEA-114 | Compare plugin gate, editor/navigation and formatting. |
| [GWT](https://www.jetbrains.com/help/idea/2026.3/gwt.html) | IDEA-108, IDEA-114 | Compare plugin availability only; do not infer installed feature parity. |
| [Interactive Groovy console](https://www.jetbrains.com/help/idea/2026.3/interactive-groovy-console.html) | IDEA-047, IDEA-101 | Compare console editor split, gutter run and output toolbar. |
| [Jakarta Server Faces (JSF)](https://www.jetbrains.com/help/idea/2026.3/javaserver-faces-jsf.html) | IDEA-068, IDEA-114 | Compare plugin availability only; do not infer installed feature parity. |
| [Ktor](https://www.jetbrains.com/help/idea/2026.3/ktor.html) | IDEA-043, IDEA-065, IDEA-071 | Compare wizard, route URL filter, route usages and Endpoints tree. |
| [Groovy Interactive Console](https://www.jetbrains.com/help/idea/2026.3/launching-groovy-interaction-console.html) | IDEA-047 | Compare module selector, run shortcut and result. |
| [Manage deployed Web services](https://www.jetbrains.com/help/idea/2026.3/managing-deployed-web-services.html) | IDEA-068 | Compare entry, list controls and server response. |
| [Monitor SOAP messages](https://www.jetbrains.com/help/idea/2026.3/monitoring-soap-messages.html) | IDEA-068 | Compare monitor dialog and captured exchange. |
| [Navigation in Groovy](https://www.jetbrains.com/help/idea/2026.3/navigation-in-groovy.html) | IDEA-047, IDEA-003 | Compare popups, keyboard input and target, including Ctrl+click. |
| [Configure JavaFX Scene Builder](https://www.jetbrains.com/help/idea/2026.3/opening-fxml-files-in-javafx-scene-builder.html) | IDEA-120, IDEA-114 | Compare editor/Project menu, path picker and opened designer. |
| [OSGi](https://www.jetbrains.com/help/idea/2026.3/osgi.html) | IDEA-068, IDEA-114 | Compare plugin availability only; do not infer installed feature parity. |
| [Palette](https://www.jetbrains.com/help/idea/2026.3/palette.html) | IDEA-001, IDEA-114 | Compare Palette groups, non-palette class dialog and canvas insertion. |
| [Play Framework](https://www.jetbrains.com/help/idea/2026.3/play.html) | IDEA-046, IDEA-114 | Compare plugin availability only; do not infer installed feature parity. |
| [Java FX tab](https://www.jetbrains.com/help/idea/2026.3/project-structure-artifacts-java-fx-tab.html) | IDEA-120, IDEA-071 | Compare tab fields, signing dialog and built artifact. |
| [Reactive Streams](https://www.jetbrains.com/help/idea/2026.3/reactor.html) | IDEA-114 | Compare plugin availability only; do not infer installed feature parity. |
| [Run, debug, and test Scala projects](https://www.jetbrains.com/help/idea/2026.3/run-debug-and-test-scala.html) | IDEA-046, IDEA-073, IDEA-084 | Compare gutter/config modes, sbt delegation, breakpoint behavior and test tree. |
| [Run/Debug Configuration: Groovy](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-groovy.html) | IDEA-047, IDEA-073 | Compare configuration fields, task order and console/log output. |
| [Run/Debug Configuration: Kotlin Script](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-kotlin-script.html) | IDEA-044, IDEA-073 | Compare config tab and launched command/result. |
| [Run/Debug Configuration: Kotlin](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-kotlin.html) | IDEA-044, IDEA-073 | Compare config fields and Run output. |
| [Run/debug configuration: sbt Task](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-sbt-task.html) | IDEA-046, IDEA-073 | Compare task selector, configuration tabs and output. |
| [Run/debug configuration: Scala REPL](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-scala-repl.html) | IDEA-046, IDEA-073 | Compare config tabs and interactive prompt. |
| [Run/debug configurations: ScalaTest, uTest, mUnit, Specs2](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-scala-test.html) | IDEA-046, IDEA-084, IDEA-086 | Compare framework selector, target, Run on, coverage tabs and test tree. |

## 신규 요구사항 후보

- IDEA-CAND-125-001: Exposed ORM database-aware navigation and table/entity generation ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/exposed.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Kotlin·Scala·Groovy와 선택형 JVM 플러그인의 현행 지원 경계를 구분하고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-125.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
