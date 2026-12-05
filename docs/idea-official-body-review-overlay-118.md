# IntelliJ 공식 본문 검토 0.118

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 745개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-118.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **785/1275**, 아직 검토 기록이 없는 주제는 **490개**다. 기존 요구사항 밖의 후보는 **11개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Access files on servers](https://www.jetbrains.com/help/idea/2026.3/accessing-files-on-remote-hosts.html) | IDEA-111 | Compare plugin gate, two menu paths, server selector, context actions and local-copy/diff panes. |
| [Run code inspections from the command line](https://www.jetbrains.com/help/idea/2026.3/command-line-code-inspector.html) | IDEA-038, IDEA-040; IDEA-CAND-118-001 | Compare CLI options, running-instance constraint, SDK/trust prerequisites and offline import dialog/result. |
| [Compare files from the command line](https://www.jetbrains.com/help/idea/2026.3/command-line-differences-viewer.html) | IDEA-093; IDEA-CAND-118-002 | Compare CLI argument handling, blank viewer and diff layout. |
| [Format files from the command line](https://www.jetbrains.com/help/idea/2026.3/command-line-formatter.html) | IDEA-010; IDEA-CAND-118-003 | Compare command options, directory/file mask handling, style import and changed-file results. |
| [Merge files from the command line](https://www.jetbrains.com/help/idea/2026.3/command-line-merge-tool.html) | IDEA-093 | Compare two/three-way argument branches, Merge dialog controls and saved output. |
| [Configure SDK documentation](https://www.jetbrains.com/help/idea/2026.3/configure-sdk-documentation.html) | IDEA-008, IDEA-042; IDEA-CAND-118-004 | Compare Project Structure tabs, add URL/path actions, precedence and documentation popup/browser outcome. |
| [Dev Container overview](https://www.jetbrains.com/help/idea/2026.3/connect-to-devcontainer.html) | IDEA-098 | Compare Welcome/open-project entry choices, definition selection, progress and opened project context. |
| [Create an Oracle data source using Wallet and OCI](https://www.jetbrains.com/help/idea/2026.3/connect-to-oracle-cloud-by-using-wallets.html) | DG-003, DG-004, DG-005, DG-009, DG-012 | Compare driver duplicate, native/JAR selectors, wallet file fields, Thin/OCI branch and test result. |
| [Microsoft SQL Server LocalDB](https://www.jetbrains.com/help/idea/2026.3/connecting-to-sql-server-express-localdb.html) | DG-003, DG-006, DG-011 | Compare both entry paths, instance selector, Windows/domain/Kerberos/no-auth branches, URL mode and test. |
| [Create a CockroachDB data source for a CockroachDB Basic cluster](https://www.jetbrains.com/help/idea/2026.3/create-a-cockroachdb-data-source-for-a-cockroachdb-basic-cluster.html) | DG-003, DG-012, DG-017 | Compare URL/default modes, Advanced options table, test feedback and Schemas selector. |
| [Create a data source with Okta](https://www.jetbrains.com/help/idea/2026.3/create-amazon-redshift-data-source-with-okta.html) | DG-003, DG-012 | Compare JDBC fields, external-browser prompt, return-to-IDE state, test and save. |
| [Create a data source with SAML authentication](https://www.jetbrains.com/help/idea/2026.3/create-amazon-redshift-data-source-with-saml-authentication.html) | DG-003, DG-012 | Compare SAML URL/provider fields, browser handoff, test result and saved source. |
| [Create Redis data source for Azure Cache for Redis](https://www.jetbrains.com/help/idea/2026.3/create-redis-data-source-for-azure-cache-for-redis.html) | DG-003, DG-008, DG-012 | Compare Redis URL, authentication, SSL checkbox, Test Connection and tree. |
| [Create a Snowflake data source with Google Workspace SSO and Google Authenticator MFA](https://www.jetbrains.com/help/idea/2026.3/create-snowflake-data-source-with-google-sso-and-mfa.html) | DG-003, DG-012 | Compare Authenticator fields, SSO/MFA browser sequence, test and save. |
| [Create a Snowflake data source with key pair authentication](https://www.jetbrains.com/help/idea/2026.3/create-snowflake-data-source-with-key-pair-authentication.html) | DG-003, DG-009, DG-012 | Compare auth dropdown, SSL key file picker, password-empty branch and test. |
| [Create Snowflake data sources with Okta SSO and Duo MFA](https://www.jetbrains.com/help/idea/2026.3/create-snowflake-data-sources-with-okta-and-duo.html) | DG-003, DG-012 | Compare Okta versus Duo MFA branch, browser handoff, return-to-IDE state and test. |
| [Debug GraalVM native images](https://www.jetbrains.com/help/idea/2026.3/debug-graalvm-native.html) | IDEA-075, IDEA-080; IDEA-CAND-118-005 | Compare plugin prerequisite, Native Image/Attach dialogs, Debug button, source mapping and stop behavior. |
| [Debugging in Kubernetes](https://www.jetbrains.com/help/idea/2026.3/debugging-in-kubernetes.html) | IDEA-100, IDEA-075; IDEA-CAND-118-006 | Compare Services context/toolbar, custom dialog, recent commands settings, attach output and Telepresence branch. |
| [Debug Oracle PL/SQL code](https://www.jetbrains.com/help/idea/2026.3/debugging-oracle-pl-sql-code.html) | DG-024, DG-081; DG-CAND-118-007 | Compare recompile dialog, Execute Routine/session picker, breakpoint markers, Debug entry and stepping mode. |
| [Deploy a Java web application inside an application server container](https://www.jetbrains.com/help/idea/2026.3/deploying-a-web-app-into-an-app-server-container.html) | IDEA-068, IDEA-099 | Compare project wizard, artifact build dialog, Services image menu, Create Docker Configuration and browser result. |
| [Deploy files to a server](https://www.jetbrains.com/help/idea/2026.3/deploying-applications.html) | IDEA-111, IDEA-068 | Compare plugin gate, configuration types, root/path mapping and upload/download actions. |
| [Docker Image run configuration](https://www.jetbrains.com/help/idea/2026.3/docker-image-run-configuration.html) | IDEA-099, IDEA-073 | Compare configuration fields, Modify options menu, command preview and Services/Run output. |
| [Docker run configurations](https://www.jetbrains.com/help/idea/2026.3/docker-run-configurations.html) | IDEA-099, IDEA-073 | Compare type selector, automatically generated configurations, Before launch picker and execution order. |
| [Docker run targets](https://www.jetbrains.com/help/idea/2026.3/docker-run-targets.html) | IDEA-099, IDEA-073 | Compare target settings, run-configuration target selector and runtime/debug output. |
| [Deploy and debug a Java web application inside a container running Tomcat](https://www.jetbrains.com/help/idea/2026.3/docker-tutorial-tomcat-debug.html) | IDEA-068, IDEA-075, IDEA-099 | Compare clone/window prompt, artifact build, Compose gutter run, remote attach, breakpoint and pause. |
| [Dockerfile run configuration](https://www.jetbrains.com/help/idea/2026.3/dockerfile-run-configuration.html) | IDEA-099, IDEA-073 | Compare configuration fields, Modify options, build output, image/container nodes and command preview. |
| [Dockerize a Java application](https://www.jetbrains.com/help/idea/2026.3/dockerize-java-app.html) | IDEA-099, IDEA-073 | Compare Java wizard, New File popup, Dockerfile gutter action, Services image menu and Push dialog. |
| [Editing data in MongoDB](https://www.jetbrains.com/help/idea/2026.3/editing-data-in-mongodb.html) | DG-003, DG-062, DG-064, DG-065 | Compare collection grid context/toolbar, unset fields, type editor, pending preview and Submit result. |
| [Interactive debugger console](https://www.jetbrains.com/help/idea/2026.3/interactive-debugger-console.html) | IDEA-106, IDEA-080 | Compare debug-only pane visibility, completion, object preview, source links and filter/group controls. |
| [Metadata and introspection](https://www.jetbrains.com/help/idea/2026.3/introspection.html) | DG-017, DG-019, DG-020, DG-021, DG-027 | Compare N-of-M popup, Schemas/Options tabs, introspection level controls, refresh scope and SQL resolution. |
| [Jakarta Data](https://www.jetbrains.com/help/idea/2026.3/jakarta-data.html) | IDEA-068, IDEA-060, IDEA-062; IDEA-CAND-118-008 | Compare plugin gate, wizard dependency choices, New Class popup, JDQL diagnostics and JPA Console. |
| [Spring Data](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-spring-data.html) | IDEA-059, IDEA-061; IDEA-CAND-118-009 | Compare optional plugin availability, repository wizard, palette/toolbar, intention popup, query condition grid and generated source. |
| [Find vulnerable and malicious dependencies](https://www.jetbrains.com/help/idea/2026.3/package-analysis.html) | IDEA-040, IDEA-038 | Compare plugin gate, editor markers, Analyze Code scope dialog, Problems Security tab, ignore reason and inspection settings. |
| [Configure Web application deployment](https://www.jetbrains.com/help/idea/2026.3/configure-web-app-deployment.html) | IDEA-068, IDEA-071 | Compare Project Structure Artifacts page, artifact type menu, Output Layout directory/copy dialogs and build output. |
| [Resource files](https://www.jetbrains.com/help/idea/2026.3/resource-files.html) | IDEA-014, IDEA-071; IDEA-CAND-118-010 | Compare Compiler resource pattern field, defaults, build copy behavior and classpath resource loading. |
| [SQL for MongoDB](https://www.jetbrains.com/help/idea/2026.3/sql-for-mongodb.html) | DG-003, DG-031, DG-044; DG-CAND-118-011 | Compare query context popup, translated preview/copy/run controls, supported clauses and rejection messages. |
| [Run a database in a Docker container](https://www.jetbrains.com/help/idea/2026.3/running-a-dbms-image.html) | IDEA-099, DG-003 | Compare Services pull/container dialogs, port/environment controls, Inspect output and database connection test. |
| [Run SSH terminal](https://www.jetbrains.com/help/idea/2026.3/running-ssh-terminal.html) | IDEA-101, IDEA-096 | Compare plugin gate, SSH Terminal settings, session picker, missing-config dialog and terminal tab. |
| [Virtual columns](https://www.jetbrains.com/help/idea/2026.3/virtual-columns.html) | DG-026 | Compare New menu, expression dialog, external data save prompt, virtual icon and grid value. |
| [User files](https://www.jetbrains.com/help/idea/2026.3/working-with-user-files.html) | DG-032, DG-045, DG-031 | Compare New File popup, editor dialect selector, settings mapping and SQL-file run configuration. |

## 신규 요구사항 후보

- IDEA-CAND-118-001: Headless inspection launcher and offline Problems import ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/command-line-code-inspector.html))
- IDEA-CAND-118-002: External command-line diff and merge entry points ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/command-line-differences-viewer.html))
- IDEA-CAND-118-003: Headless code formatter with profile and file-mask options ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/command-line-formatter.html))
- IDEA-CAND-118-004: Per-SDK external documentation URL and local archive configuration ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/configure-sdk-documentation.html))
- IDEA-CAND-118-005: GraalVM native-image debugging and attach configuration ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/debug-graalvm-native.html))
- IDEA-CAND-118-006: Kubernetes ephemeral debug container and Telepresence controls ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/debugging-in-kubernetes.html))
- DG-CAND-118-007: Oracle PL/SQL routine and trigger debugger with stepping modes ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/debugging-oracle-pl-sql-code.html))
- IDEA-CAND-118-008: Jakarta Data repository and JDQL editor assistance ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/jakarta-data.html))
- IDEA-CAND-118-009: Optional JPA Buddy repository and query generation dialogs ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-spring-data.html))
- IDEA-CAND-118-010: Compiler resource-file pattern and output copy rules ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/resource-files.html))
- DG-CAND-118-011: MongoDB SQL-to-JavaScript translation and preview ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/sql-for-mongodb.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

원격 파일·CLI 도구·컨테이너 실행, 데이터베이스 클라우드 인증·메타데이터·MongoDB 편집의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-118.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
