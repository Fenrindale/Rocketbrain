# IntelliJ 공식 본문 검토 0.120

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 825개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-120.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **865/1275**, 아직 검토 기록이 없는 주제는 **410개**다. 기존 요구사항 밖의 후보는 **1개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Amazon Redshift](https://www.jetbrains.com/help/idea/2026.3/amazon-redshift.html) | DG-003, DG-006, DG-017 | Compare selector, auth/URL branches, driver prompt, Test Connection and Schemas tab. |
| [Apache Cassandra](https://www.jetbrains.com/help/idea/2026.3/apache-cassandra.html) | DG-003, DG-005, DG-017 | Compare connection fields, driver/auth branches, test and keyspace selector. |
| [Apache Derby](https://www.jetbrains.com/help/idea/2026.3/apache-derby.html) | DG-003, DG-005, DG-017 | Compare file picker, Create Database checkbox, network branch, test and tree. |
| [Apache Hive](https://www.jetbrains.com/help/idea/2026.3/apache-hive.html) | DG-003, DG-006, DG-017 | Compare Hive fields, auth/URL branches, driver prompt, test and Schemas tab. |
| [AWS](https://www.jetbrains.com/help/idea/2026.3/clouds-aws.html) | DG-003, DG-012, DG-017; DG-CAND-120-001 | Compare plugin prompt, AWS auth/proxy fields, resource picker, Create data source and test. |
| [Azure](https://www.jetbrains.com/help/idea/2026.3/clouds-azure.html) | DG-003, DG-012, DG-017 | Compare plugin prompt, auth popup, resource picker, generated source, test and schema selection. |
| [Google Cloud](https://www.jetbrains.com/help/idea/2026.3/clouds-google-cloud.html) | DG-003, DG-012, DG-017 | Compare plugin install, browser handoff, Project ID, proxy, resource picker and test. |
| [Clouds](https://www.jetbrains.com/help/idea/2026.3/clouds.html) | DG-003, DG-012 | Compare cloud provider menu, plugin prompt, account flow and generated connection fields. |
| [CockroachDB](https://www.jetbrains.com/help/idea/2026.3/cockroachdb.html) | DG-003, DG-006, DG-017 | Compare connection modes, driver, test, schema picker and tree. |
| [Couchbase Query Service](https://www.jetbrains.com/help/idea/2026.3/couchbase-query.html) | DG-003, DG-006, DG-017 | Compare Couchbase-specific fields, driver, test, scope selector and tree. |
| [DDL mappings](https://www.jetbrains.com/help/idea/2026.3/ddl-mappings.html) | DG-082, DG-083, DG-084, DG-085 | Compare mapping dialog, three context actions, SQL preview/application and generated files. |
| [Amazon DocumentDB](https://www.jetbrains.com/help/idea/2026.3/documentdb.html) | DG-003, DG-006, DG-017 | Compare URL/auth branches, driver, test and database selector. |
| [Amazon DynamoDB](https://www.jetbrains.com/help/idea/2026.3/dynamodb.html) | DG-003, DG-012, DG-017 | Compare AWS-specific connection/auth fields, driver prompt, test and table tree. |
| [Exasol](https://www.jetbrains.com/help/idea/2026.3/exasol.html) | DG-003, DG-006, DG-017 | Compare fields, auth mode, driver, test and schema selector. |
| [Glossary for the database management functionality](https://www.jetbrains.com/help/idea/2026.3/glossary-database-tools-and-sql.html) | DG-047, DG-054, DG-095 | Use linked functional pages for same-input tests; compare table double-click session and editor client. |
| [Greenplum](https://www.jetbrains.com/help/idea/2026.3/greenplum.html) | DG-003, DG-006, DG-017 | Compare connection fields, auth/URL branches, test and tree. |
| [H2](https://www.jetbrains.com/help/idea/2026.3/h2.html) | DG-003, DG-005, DG-017 | Compare file picker versus network mode, URL, driver, test and schema tree. |
| [MongoDB introspection](https://www.jetbrains.com/help/idea/2026.3/how-to-fetch-more-fields-for-mongodb-introspection.html) | DG-019, DG-020 | Compare Advanced parameter table, value editing, refresh and newly discovered fields. |
| [IBM Db2 LUW](https://www.jetbrains.com/help/idea/2026.3/ibm-db2-luw.html) | DG-003, DG-006, DG-017 | Compare Db2-specific connection/auth branches, driver, test and schema selector. |
| [Introspection levels](https://www.jetbrains.com/help/idea/2026.3/introspection-levels.html) | DG-019, DG-020 | Compare context levels, defaults/thresholds, View Options icon toggle, auto-sync and object refresh. |
| [Pre-introspected objects from system catalogs](https://www.jetbrains.com/help/idea/2026.3/pre-introspected-objects-from-system-catalogs.html) | DG-021, DG-017, DG-027 | Compare Options checkbox, schema popup lightning icon, tree visibility and completion. |
| [Run queries and files](https://www.jetbrains.com/help/idea/2026.3/run-queries-and-files.html) | DG-044, DG-045, DG-054, DG-055 | Use the linked functional pages for same-input tests; no direct action is asserted by this index. |
| [Sybase ASE](https://www.jetbrains.com/help/idea/2026.3/sybase-ase.html) | DG-003, DG-005, DG-017 | Compare Sybase driver options, authentication/URL branches, test and schema tree. |
| [Troubleshooting materials](https://www.jetbrains.com/help/idea/2026.3/troubleshooting-materials.html) | DG-004, DG-052 | Compare Help menu actions, SQL log setting, log files and debug-category persistence. |
| [Vertica](https://www.jetbrains.com/help/idea/2026.3/vertica.html) | DG-003, DG-006, DG-017 | Compare connection fields, auth/URL branches, driver, test and schema selection. |
| [Virtual foreign keys](https://www.jetbrains.com/help/idea/2026.3/virtual-foreign-keys.html) | DG-025, DG-028, DG-066 | Compare table action and ON intention, Modify dialog, XML save prompt, rule debugger and completion. |
| [Connect to a web server](https://www.jetbrains.com/help/idea/2026.3/configuring-synchronization-with-a-remote-host.html) | IDEA-111 | Compare server list, mapping tabs, default selector and Remote Host/upload behavior. |
| [Create SSH configurations](https://www.jetbrains.com/help/idea/2026.3/create-ssh-configurations.html) | IDEA-096, IDEA-111 | Compare backend/auth fields, OpenSSH config parser setting, project scope, test feedback and host picker. |
| [Create a remote server configuration](https://www.jetbrains.com/help/idea/2026.3/creating-a-remote-server-configuration.html) | IDEA-111 | Compare protocol popup, Connection/Mappings tabs, rsync/SSH branches, root URL and tree. |
| [Create an in-place server configuration](https://www.jetbrains.com/help/idea/2026.3/creating-in-place-server-configuration.html) | IDEA-111 | Compare In place menu, Create New Server dialog, URL validation and mapping. |
| [Create a local server configuration](https://www.jetbrains.com/help/idea/2026.3/creating-local-server-configuration.html) | IDEA-111 | Compare Add menu, Connection/Mappings tabs, folder chooser, URL preview and transfer. |
| [Customize upload and download](https://www.jetbrains.com/help/idea/2026.3/customizing-upload.html) | IDEA-111 | Compare Options versus Advanced fields, protocol-specific visibility, transfer behavior and logs. |
| [Docker Compose](https://www.jetbrains.com/help/idea/2026.3/docker-compose.html) | IDEA-099, IDEA-073 | Compare file detection banner/settings, New File popup, gutter/configuration, Services scale/stop. |
| [Docker containers](https://www.jetbrains.com/help/idea/2026.3/docker-containers.html) | IDEA-099, IDEA-101 | Compare Create popup/configuration, Dockerfile gutter, container tabs and context actions. |
| [Docker images](https://www.jetbrains.com/help/idea/2026.3/docker-images.html) | IDEA-099 | Compare registry dialog, pull completion, gutter build, push/copy dialogs and image tree. |
| [Docker troubleshooting](https://www.jetbrains.com/help/idea/2026.3/docker-troubleshooting.html) | IDEA-099, IDEA-114 | Compare error messages, File Types pattern table, Docker recognition and retry. |
| [Docker](https://www.jetbrains.com/help/idea/2026.3/docker.html) | IDEA-099 | Compare two add paths, connection fields, validation and Services tree. |
| [Organize servers into groups](https://www.jetbrains.com/help/idea/2026.3/server-groups.html) | IDEA-111 | Compare group dialog, project-only checkbox, nested server list and Upload target menu. |
| [Tutorial: Deployment in IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/tutorial-deployment-in-product.html) | IDEA-111 | Compare setup dialog, Project upload menu, File Transfer, compare pane and download. |
| [Podman](https://www.jetbrains.com/help/idea/2026.3/podman.html) | IDEA-099 | Compare daemon connection fields, socket path, Podman error branch and Services tree. |

## 신규 요구사항 후보

- DG-CAND-120-001: Cloud-provider database discovery and source creation wizard ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/clouds-aws.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

DB 연결·클라우드 발견·메타데이터, 원격 배포·Docker 도구창의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-120.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
