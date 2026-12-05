# IntelliJ 공식 본문 검토 0.119

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 785개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-119.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **825/1275**, 아직 검토 기록이 없는 주제는 **450개**다. 기존 요구사항 밖의 후보는 **4개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Cannot connect to MySQL 5.1](https://www.jetbrains.com/help/idea/2026.3/cannot-connect-to-mysql-5-1.html) | DG-001, DG-004, DG-005 | Compare both driver-version routes, download prompt, test feedback, Schemas tab and tree. |
| [Create Google BigQuery data sources using different authentication methods](https://www.jetbrains.com/help/idea/2026.3/connect-to-bigquery.html) | DG-003, DG-012, DG-017 | Compare all auth modes, browser/code handoff, key-file picker, Test Connection and Schemas tab. |
| [Create an Apache Cassandra data source with SSL](https://www.jetbrains.com/help/idea/2026.3/how-to-connect-to-cassandra-with-ssl.html) | DG-003, DG-005, DG-008, DG-009 | Compare driver version, Advanced VM options, JDBC URL, Test Connection and keyspace selector. |
| [Create a PostgreSQL data source for Heroku Postgres without SSL validation](https://www.jetbrains.com/help/idea/2026.3/how-to-connect-to-heroku-postgres.html) | DG-003, DG-008, DG-012 | Compare General/SSH-SSL/Advanced tabs, property editing, test and schema selection. |
| [Create an Oracle data source using OCI](https://www.jetbrains.com/help/idea/2026.3/how-to-connect-to-oracle-with-oci.html) | DG-003, DG-004, DG-005, DG-012 | Compare duplicate driver flow, native path, TNS completion, driver-mode branch and test result. |
| [Edit individual files on remote hosts](https://www.jetbrains.com/help/idea/2026.3/editing-individual-files-on-remote-hosts.html) | IDEA-111 | Compare default-host menu, Remote Host tree, editor status toolbar, upload/compare/revert and close prompt. |
| [Exclude files and folders from uploading and downloading](https://www.jetbrains.com/help/idea/2026.3/excluding-files-and-folders-from-deployment.html) | IDEA-111 | Compare Excluded Paths tab, remote context menu, pattern field and actual transfer list. |
| [Upload and download files](https://www.jetbrains.com/help/idea/2026.3/uploading-and-downloading-files.html) | IDEA-111 | Compare context actions, Commit menu, Options branches, File Transfer log and download result. |
| [Configuring JavaScript debugger](https://www.jetbrains.com/help/idea/2026.3/configuring-javascript-debugger.html) | IDEA-106, IDEA-079 | Compare settings paths, checkbox/pattern controls, browser profile selector and actual debug session. |
| [Debug Kotlin coroutines](https://www.jetbrains.com/help/idea/2026.3/debug-kotlin-coroutines.html) | IDEA-083, IDEA-089 | Compare Layout Settings tab visibility, coroutine tree, state labels and dump action. |
| [Tutorial: Debug your first Kotlin application](https://www.jetbrains.com/help/idea/2026.3/debug-your-first-kotlin-application.html) | IDEA-044, IDEA-075, IDEA-080 | Compare gutter popup, run-config argument field, breakpoint, Debug pane and step controls. |
| [Debugging with Mozilla rr](https://www.jetbrains.com/help/idea/2026.3/debugging-with-mozilla-rr.html) | IDEA-075, IDEA-079; IDEA-CAND-119-001 | Compare Go-only prerequisite, gutter menu, trace chooser, Rewind control and remote attach variant. |
| [Exploring Windows minidumps](https://www.jetbrains.com/help/idea/2026.3/exploring-windows-minidumps.html) | IDEA-075, IDEA-080 | Compare Go configuration, Open Core Dump path, file fields and resulting stack/variables. |
| [Using profiler labels](https://www.jetbrains.com/help/idea/2026.3/using-profiler-labels.html) | IDEA-087 | Compare Go-only prerequisite, label filter, Graph plugin prompt and profile visualization. |
| [Change the boot Java runtime of the IDE](https://www.jetbrains.com/help/idea/2026.3/switching-boot-jdk.html) | IDEA-042, IDEA-113; IDEA-CAND-119-002 | Compare Find Action result, runtime dialog, custom/default branches, restart and runtime persistence. |
| [Quarkus run configuration](https://www.jetbrains.com/help/idea/2026.3/quarkus-run-configuration.html) | IDEA-066, IDEA-073, IDEA-075 | Compare two configuration types, fields, gutter creation, run target and Run/Debug output. |
| [Create a new JavaFX project](https://www.jetbrains.com/help/idea/2026.3/javafx.html) | IDEA-120, IDEA-042 | Compare plugin gate, project wizard, JDK add/download, gutter Run, window and package task. |
| [Package JavaFX applications](https://www.jetbrains.com/help/idea/2026.3/packaging-javafx-applications.html) | IDEA-120, IDEA-073 | Compare artifact type menu, JavaFX tab, main-class field, build popup and output. |
| [Set up JNI development in Gradle project](https://www.jetbrains.com/help/idea/2026.3/setting-up-jni-development-in-gradle-project.html) | IDEA-070, IDEA-071, IDEA-073 | Compare Gradle import, source tree, native build tasks, VM option and run output. |
| [Tutorial: Test-driven development with Kotlin](https://www.jetbrains.com/help/idea/2026.3/tdd-with-kotlin.html) | IDEA-044, IDEA-084, IDEA-085 | Compare Kotlin wizard, Generate menu, intentions, test run key, result icons and navigation. |
| [Web UI Test Automation](https://www.jetbrains.com/help/idea/2026.3/ui-test-automation.html) | IDEA-084, IDEA-085, IDEA-106; IDEA-CAND-119-003 | Compare plugin gate, Web Inspector selection, locator insertion, run/debug configuration and results. |
| [Run/Debug Configuration: GlassFish Server](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-glassfish-server.html) | IDEA-068, IDEA-073 | Compare Local/Remote tabs, Configure server dialog, staging fields, update action and deployment output. |
| [Run/Debug Configuration: TomEE Server](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-tomee.html) | IDEA-068, IDEA-073 | Compare Local/Remote Server and Deployment tabs, staging, update dialog and output. |
| [Configure static content resources](https://www.jetbrains.com/help/idea/2026.3/web-application-static-content.html) | IDEA-068, IDEA-071 | Compare Web facet list, path dialog, target mapping and artifact output. |
| [Web resource directory path dialog](https://www.jetbrains.com/help/idea/2026.3/web-resource-directory-path-dialog.html) | IDEA-068, IDEA-071 | Compare two dialog fields, root slash handling and resulting mapping row. |
| [Java EE Application facet page](https://www.jetbrains.com/help/idea/2026.3/java-ee-application-facet-page.html) | IDEA-068, IDEA-071 | Compare Facet page, descriptor list, add/edit/remove actions and duplicate-descriptor behavior. |
| [Generate an XML Schema from Java Code](https://www.jetbrains.com/help/idea/2026.3/generating-xml-schema-from-java-code.html) | IDEA-068, IDEA-103; IDEA-CAND-119-004 | Compare plugin gate, Tools menu, method selector dialog and generated schema. |
| [Tutorial: Your first Jakarta EE application](https://www.jetbrains.com/help/idea/2026.3/creating-and-running-your-first-jakarta-ee-application.html) | IDEA-068, IDEA-073 | Compare wizard steps, dependency defaults, server settings, run configuration warnings and deployed URL. |
| [Tutorial: Your first RESTful web service](https://www.jetbrains.com/help/idea/2026.3/creating-and-running-your-first-restful-web-service.html) | IDEA-068, IDEA-073, IDEA-065 | Compare REST template wizard, dependency page, server registration, run config and endpoint response. |
| [Generate Java Code from WSDL dialog](https://www.jetbrains.com/help/idea/2026.3/generate-java-code-from-wsdl-or-wadl-dialog.html) | IDEA-068, IDEA-103 | Compare plugin/module gate, dialog fields by client type, status, output and generated source. |
| [Generate Java Code from XML Schema using XmlBeans Dialog](https://www.jetbrains.com/help/idea/2026.3/generate-java-code-from-xml-schema-using-xmlbeans-dialog.html) | IDEA-068, IDEA-103 | Compare active-XSD gate, schema/JAR browse fields, library checkbox and output. |
| [Generate Java from XML Schema using JAXB Dialog](https://www.jetbrains.com/help/idea/2026.3/generate-java-from-xml-schema-using-jaxb-dialog.html) | IDEA-068, IDEA-103 | Compare active-XSD gate, dialog options and generated Java package/files. |
| [Generate Schema from Instance Document Dialog](https://www.jetbrains.com/help/idea/2026.3/generate-schema-from-instance-document-dialog.html) | IDEA-068, IDEA-103 | Compare active-XML gate, input/output browse, design/inference controls and XSD. |
| [Generate WSDL from Java dialog](https://www.jetbrains.com/help/idea/2026.3/generate-wsdl-from-java-dialog.html) | IDEA-068, IDEA-103 | Compare plugin/class gate, method checkboxes, service-type-dependent controls and WSDL. |
| [Generate XML Schema From Java Using JAXB Dialog](https://www.jetbrains.com/help/idea/2026.3/generate-xml-schema-from-java-using-jaxb-dialog.html) | IDEA-068, IDEA-103 | Compare active-class gate, method list checkbox and output XSD. |
| [Generate Client-side XML-Java binding](https://www.jetbrains.com/help/idea/2026.3/generating-client-side-xml-java-binding.html) | IDEA-068, IDEA-103 | Compare module selection, dialog service type branch, URL, output/package and generated files. |
| [Generating instance documents from XML schemas](https://www.jetbrains.com/help/idea/2026.3/generating-instance-document-from-xml-schema.html) | IDEA-068, IDEA-103 | Compare XSD gate, root selector, option checkboxes and generated XML. |
| [Generate Java Code from XML Schema](https://www.jetbrains.com/help/idea/2026.3/generating-java-code-from-xml-schema.html) | IDEA-068, IDEA-103 | Compare JAXB/XmlBeans menu branches, dialogs, plugin gate and output types. |
| [Generate WSDL document from Java](https://www.jetbrains.com/help/idea/2026.3/generating-wsdl-document-from-java-code.html) | IDEA-068, IDEA-103 | Compare class selection, menu, WSDL dialog and generated descriptor. |
| [Generating XML schemas from instance documents](https://www.jetbrains.com/help/idea/2026.3/generating-xml-schema-from-instance-document.html) | IDEA-068, IDEA-103 | Compare active-XML gate, generation dialog defaults and produced schema. |

## 신규 요구사항 후보

- IDEA-CAND-119-001: Go rr execution recording and reverse debugger workflow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/debugging-with-mozilla-rr.html))
- IDEA-CAND-119-002: IDE boot Java runtime selector separate from project SDK ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/switching-boot-jdk.html))
- IDEA-CAND-119-003: Optional web test automation and Web Inspector locator workflow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/ui-test-automation.html))
- IDEA-CAND-119-004: Optional XML Schema, JAXB, XmlBeans and WSDL generation dialogs ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/generating-xml-schema-from-java-code.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

클라우드 DB·원격 배포, Kotlin/Go 디버깅, Jakarta EE·XML 생성 대화상자의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-119.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
