# Oracle 중앙 연결 초안 — 0.44

기준: `docs/oracle-sqlserver-provider-044-audit-20261203.md`. 공식 [DataGrip Oracle 연결 문서](https://www.jetbrains.com/help/datagrip/2026.3/oracle.html)와 [Oracle JDBC 문서](https://docs.oracle.com/en/database/oracle/oracle-database/21/jajdb/oracle/jdbc/OracleDriver.html)의 Thin URL 형식만 사양 입력으로 사용했다. JetBrains 코드와 에셋은 사용하지 않았다.

| 경로 | 이번 구현 | 검증 |
| --- | --- | --- |
| Data Sources and Drivers > Oracle | SID 또는 Service name, Host, Port 1521, User & Password, 생성 URL, Advanced의 로컬 JAR 선택 | 중앙 창 DOM·세션 모의 시험 |
| Test Connection | 정확한 로컬 JAR에서 `oracle.jdbc.OracleDriver` 클래스·SHA-256을 검사하고 사용자 승인을 받은 뒤 일반 JDBC catalog 실행. 비밀번호는 호출에만 전달 | 모의 JDBC 실행 시험 |
| Apply/OK/Cancel | 프로필과 JAR 식별값만 보관. Cancel은 초안을 폐기하며 저장된 비밀번호는 없음 | 세션·저장소 시험 |
| Database Explorer | 저장한 Oracle 프로필 첫 노드, 연결 시 비밀번호 재입력, catalog가 반환한 객체 이름 표시 | 트리 모의 시험 |

TNS, Long, URL only, OCI, SYSDBA/SYSOPER, Kerberos, No auth, SSH/SSL, 스키마 선택, 쿼리 콘솔, 그리드는 이 분기에서 사용 불가로 표시한다. Oracle 실서버와 설치본 입력, 원본 DataGrip 설정 창의 조건별 동작은 확인하지 않았다. 이 구현은 해당 항목의 전체 지원이나 동일성 판정이 아니다. 기존 Oracle 루틴 디버깅 프로브와도 별개다.

검증 명령: `node --test test/oracle-dialog-adapter.test.js test/data-source-dialog-session.test.js test/sqlite-dialog-adapter.test.js test/desktop-workbench.test.js` 및 `pnpm build`.
