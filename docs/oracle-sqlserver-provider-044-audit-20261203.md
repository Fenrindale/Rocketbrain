# Oracle·SQL Server 중앙 데이터 소스 경로: 0.44 착수 감사

기준 소스: 0.43 통합 `c6e09459e8ce902845a5341f89a11cbbef2d2d57` (2026-12-03). 이 문서는 두 공급자의 요구사항과 **현재 구현 여부**를 구분한다. 공식 문서의 기능 목록이나 원본 메뉴 행은 Rocketbrain 지원 증거가 아니다. Windows 잠금 중 원본·Rocketbrain에 입력하지 않았고, 자격 증명이나 원격 서버를 사용하지 않았다.

## 연결 계약

| 대상 | 공식 2026.3 문서의 분기 | 아직 직접 확인할 조건 |
| --- | --- | --- |
| [Microsoft SQL Server](https://www.jetbrains.com/help/datagrip/2026.3/microsoft-sql-server.html), `DG-PROV-CONNECT-019` | File > New > Data Source 또는 Database Explorer의 New에서 선택. Microsoft SQL Server와 jTds 드라이버를 구분한다. Connection type은 **Default**(Host, Port 기본 1433, Instance, Database, 생성·수정 URL)와 **URL only**(입력 URL 그대로)이다. 전용 문서에는 User & Password, Kerberos, No auth, Domain credentials가 열거된다. | [Windows SSO 튜토리얼](https://www.jetbrains.com/help/datagrip/2026.3/db-tutorial-connecting-to-ms-sql-server.html)의 jTds **Windows credentials** 표시 조건과 Default/URL only별 입력 전환, Domain 필드, Kerberos 티켓, TCP/IP·방화벽·SQL Server Browser·Instance 실패 경로. Windows credentials가 URL only에도 있는지는 확정하지 않는다. |
| [Oracle](https://www.jetbrains.com/help/datagrip/2026.3/oracle.html), `DG-PROV-CONNECT-023` | 같은 진입. Oracle와 구버전 Oracle 드라이버를 구분한다. **SID**(Host, Port 기본 1521, SID), **Service name**(Host, Port, Service), **TNS**(`tnsnames.ora`가 있는 `TNSADMIN` 폴더, TNS name), **Long**(확장 JDBC URL), **URL only**(입력 URL 그대로). 문서는 User & Password, Kerberos, SYSDBA, SYSOPER, No auth와 Thin·OCI·OCI8을 설명한다. | 드라이버·전송 모드별로 실제 표시되는 인증·필드, OCI 네이티브 라이브러리 실패, TNS 파일·이름 오류, SID와 Service의 다른 URL, 관리자 권한 인증 결과. 목록에 있다는 사실만으로 모든 조합의 표시·성공을 확정하지 않는다. |

두 공급자에 공통으로 [Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)의 Driver Files 준비/등록, General·Options·SSH/SSL·Schemas·Advanced, Test Connection, Apply/OK/Cancel, Schemas 선택, Explorer 결과와 재시작 보존을 검수해야 한다. [SSH/SSL 설정](https://www.jetbrains.com/help/datagrip/2026.3/configuring-ssh-and-ssl.html)은 SSH 호스트·포트·사용자와 암호/키/에이전트, SSL CA/신뢰 저장소·클라이언트 인증서와 Require/Verify CA/Full Verification을 설명한다. 각 공급자의 실제 탭 활성 조건은 원본 설치본에서 확인해야 한다. URL only에 비밀정보를 넣으면 설정·로그에 평문으로 남을 수 있으므로 개별 인증 입력과 분리해 다룬다. `DG-PROV-CONNECT-020` LocalDB와 `007` Azure SQL Database는 별도 계약이다.

## 증거별 현재 판정

| 증거 채널 | 확인된 것 | 판정 한계 |
| --- | --- | --- |
| 공식 문서 | 위 연결 유형, 드라이버·인증·공통 창의 입력 후보. [P0 분기표](datagrip-p0-connection-branches-20261203.md)에 이미 수록. | 문서 설명은 0.43 설치본 구현이나 원본의 조건부 화면 관찰이 아니다. |
| 원본 DataGrip 2026.3 | 격리 Home의 [전체 공급자 메뉴](datagrip-provider-menu-cli-observation-20261203.md)에서 SQL Server 21행, Oracle 25행을 직접 관찰. Home의 SQL Server 빠른 행도 [촬영](datagrip-home-entry-043-source.md). | 두 공급자의 **설정 창·Test·Apply·취소·재시작·실서버 결과는 미관찰**. |
| 0.43 소스 | [공급자 카탈로그](../src/db/data-source-provider-catalog.js)는 두 이름을 목록에 두지만 `dialogAdapter: null`, `rocketbrainDialogStatus: unavailable`로 만든다. [중앙 창 세션](../src/db/data-source-dialog-session.js)의 Add는 이 경우 Drivers 설명 화면으로 전환하며 Test/Apply는 생성하지 않는다. [메뉴 어댑터](../src/db/connection-profiles-vscode.js)는 `dialogAdapter`가 없으면 `available: false`로 내보낸다. Home SQL Server 빠른 행도 `Unavailable`이다. | 공급자 이름과 버튼 배치는 연결 기능이 아니다. 현재 중앙 창에서 Oracle·SQL Server 프로필을 만들거나 시험할 수 없다. |
| 별도 코드·시험 | [일반 JDBC 실행기](../src/db/jdbc.js)는 승인된 외부 JAR로 제한적 catalog/describe/읽기 질의를 수행할 수 있다. 그리드는 PostgreSQL 전용 경로를 사용한다. [Oracle 루틴 디버그 프로브](../src/db/oracle-debug/probe-jdbc.js)와 조건부 [Oracle Free 실서버 시험](../test/oracle-probe-live.test.js)은 별도 디버깅 기능이다. | 일반 JDBC와 프로브를 중앙 Oracle 연결·탐색·SQL·그리드 지원으로 세지 않는다. SQL Server 전용 실서버 시험 경로는 이 감사에서 찾지 못했다. Oracle 실서버 시험은 `ROCKETBRAIN_ORACLE_PROBE_FIXTURE`가 없으면 skip이며 이번 감사에서 실행하지 않았다. |
| Rocketbrain 설치본·서버 | 이번 감사에서 신규 입력·접속을 수행하지 않았다. [기존 공급자 감사](datagrip-provider-coverage-audit-20261203.md)는 중앙 어댑터 3종과 두 공급자의 미구현 상태를 기록한다. | Oracle·SQL Server의 설치본 성공이나 원본과 동일 조건 검증은 **없다**. 전체 원장의 동일 조건 연결 관문도 [0/357](requirements-coverage-ledger-20261202.md)이다. |

## 0.44의 제한된 다음 구현 범위

1. `DG-WF-DATASOURCES-001`, `P0-SCREEN-030`, `DG-PROV-CONNECT-019/023`에 두 공급자의 **실제 중앙 창 초안**을 추가한다. 우선 SQL Server Default와 Oracle SID/Service name의 User & Password에 한정해 조건부 필드·기본값·생성 URL·Driver 선택·편집·Cancel을 구현한다. 나머지 공식 분기는 화면에서 구분하되 연결 가능한 것처럼 표시하지 않는다.
2. 승인된 정확한 JDBC 드라이버 JAR과 클래스, 프로필·비밀번호 보관을 공급자별로 묶고 Test Connection, Apply/OK, Explorer 첫 노드까지 연결한다. 일반 JDBC 실행기의 DB별 메타데이터·URL·인증 동작을 별도 검사하며 PostgreSQL 그리드 코드를 두 공급자에 재사용한다고 가정하지 않는다. 드라이버 없음, 잘못된 주소·인증, 취소 후 초안 폐기를 수용 시험으로 둔다.
3. 원본 관찰이 가능해지면 두 공급자의 기본 창부터 Connection type·Authentication·Driver·SSH/SSL 전환, Test 오류, Apply/Cancel/재시작을 같은 fixture ID로 촬영한다. 일회용 Oracle·SQL Server 서버와 적법하게 준비한 드라이버가 확보된 경우에만 해당 분기의 **실제 접속**을 검증한다. OCI/TNS/SYSDBA·SYSOPER, Kerberos/Domain/Windows SSO, jTds, URL only, SSH/SSL, 스키마·SQL·그리드는 각각 독립 후속 수용 범위다.

이 문서 추가로 기존 기능표의 완료 상태나 51×7 관문 수치를 올리지 않는다. 구현, 원본 관찰, 설치본 입력, 실서버 결과를 각 채널에 기록한 뒤에만 해당 칸을 갱신한다.
