# DataGrip 데이터 소스 창: 다음 구현 계약

2026-12-02 기준. 대상은 DataGrip 2026.3의 **새 연결 선택 → Data Sources and Drivers → Test Connection → 저장 → Database Explorer** 흐름이다. 기존 기능표의 `DG-001~005`, `DG-012`와 [작업 흐름 DB-02~04](reference-datagrip-audit-20261201.md)에 연결한다. 이 문서는 원본의 대화창을 실제로 눌러 검증했다는 기록이 아니다.

## 근거와 현재 판정

| 근거 | 확인한 범위 | 한계 |
| --- | --- | --- |
| Craft Anything CLI 0.6.1의 DataGrip Windows 빈 프로젝트 캡처 `ev_95b126fbf612589e2ae58fbb2e401c48f49a755305da99a17381764137635724` | 왼쪽 Database Explorer 헤더의 `+`와 설정 아이콘, PostgreSQL·MySQL·Microsoft SQL Server·All Data Sources 및 클라우드·데모 진입, 중앙 New Data Source의 위치 | 버튼 클릭과 팝업 결과는 0건. 조건부 안내와 데모는 고정 화면으로 간주하지 않는다. [기존 관찰 원장](datagrip-functional-inventory-20261202.md) |
| [Data Sources and Drivers 공식 문서](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)와 [공식 창 그림](https://resources.jetbrains.com/help/img/idea/2026.3/data_sources_and_drivers_dialog.png) | 왼쪽 Data Sources/Drivers 목록·도구막대와 오른쪽 선택 항목 설정, 하단 Test Connection·Problems·Cancel·Apply·OK의 구조 | 문서 그림은 Windows 설치본 클릭 캡처가 아니다. 치수·문구·실제 전환 애니메이션은 별도 관찰 대상 |
| [MySQL](https://www.jetbrains.com/help/datagrip/2026.3/mysql.html), [MariaDB](https://www.jetbrains.com/help/datagrip/2026.3/mariadb.html), [Data sources](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html) | 엔진 선택, General 입력, 드라이버 다운로드/로컬 JAR, Test Connection, Schemas 선택, Explorer 결과와 DBMS별 범위 | 공급자별 인증·속성은 각각 다르다. 51종의 화면·연결 성공을 하나의 MySQL 예로 대표하지 않는다. |
| Rocketbrain 0.28.1 소스 | 빈 화면과 Explorer의 추가 명령, 7개 엔진 선택 폼, MySQL/MariaDB 전용 폼·고급 웹뷰, 기타 엔진의 개별 명령 | 소스 진입 경로다. 원본과 같은 위치·팝업·동작의 설치본 검증이 아니다. [기존 정적 대조](datagrip-ui-route-audit-20261202.md) |

## 7개 판정 지점

| 지점 | 원본 계약과 시험할 상태 | Rocketbrain에서 이어야 할 경로 |
| --- | --- | --- |
| 시작 위치 | 빈 Explorer의 엔진 바로가기·`All Data Sources`·헤더 `+`·설정 아이콘, 중앙 New Data Source, 열린 프로젝트의 `File > New > Data Source`와 `File > Data Sources`, `Ctrl+Alt+Shift+S`를 각각 눌러 같은 창의 적절한 선택 상태로 들어간다. [공식 진입점](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) | 현재 중앙/Explorer 추가는 `rocketbrain.connections.add`에 연결되지만 `File > Data Sources`와 공급자별 직접 선택 경로는 확인되지 않았다. `src/db/connection-profiles-vscode.js`의 `openDesktopDataSource`는 7개 목록을 별도 `promptForm`으로 연다. |
| 활성 조건 | 첫 사용, 이미 저장한 소스, 미신뢰 프로젝트, 드라이버 미설치, 네트워크 단절을 각각 준비한다. 기존 소스가 없을 때도 동일 창의 빈 목록과 추가 동작이 있어야 한다. [프로젝트 보안](https://www.jetbrains.com/help/datagrip/2026.3/project-security.html) | 현재 DB 폼은 trusted workspace에서만 진행한다. 미신뢰의 화면과 복귀 경로는 설치본에서 확인해야 한다. |
| 대화창 구성 | 왼쪽에 Data Sources/Drivers 선택, 추가·삭제·복제·드라이버 이동·프로젝트/전역 이동·뒤로/앞으로와 Problems가 있다. 오른쪽 일반 소스에는 Name/Comment와 General, Options, SSH/SSL, Schemas, Advanced 탭이 같은 창 안에서 바뀐다. General은 Connection type, Driver, Host/Port 또는 File, Authentication, User/Password, Save 정책, Database, URL, Test Connection을 엔진에 맞춰 보인다. [공식 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) | MySQL/MariaDB는 간이 중앙 폼에서 Advanced 선택 시 별도 `rocketbrain.connectionEditor` 웹뷰로 이동한다. PostgreSQL/Other JDBC는 로컬 JAR 선택과 여러 Quick Pick·Input Box로 분기한다. 선택한 공급자 설정을 유지하는 단일 Data Sources and Drivers 창은 없다. |
| 입력과 취소 | MySQL/MariaDB에서 기본 TCP, Unix socket, URL only를 바꾸고 드라이버 버전·누락 드라이버 다운로드/로컬 JAR, 비밀번호 저장 Never/Until restart/For session/Forever를 확인한다. Test Connection은 설정 검사와 저장을 구별한다. Cancel·Apply·OK를 새 항목과 기존 항목에서 각각 시험해 목록과 비밀 저장 여부를 확인한다. [MySQL 절차](https://www.jetbrains.com/help/datagrip/2026.3/mysql.html) · [저장 정책](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) | 현재 간이 폼은 `Remember password` 불리언이고 Save가 기본적으로 연결 검증을 실행한다. URL only와 네 가지 비밀번호 수명, 창 전체에 대한 Apply/OK/Cancel 상태는 같은 흐름으로 연결되지 않았다. 기존 폼의 Test/Save/Save and Connect가 원본 세 버튼과 동일하다고 볼 수 없다. |
| 오류 | 드라이버 누락/다운로드 실패, DNS·인증·TLS·SSH 실패, 잘못된 URL과 스키마 introspection 실패를 구분해 해당 입력/Problems에 남기고 수정·재시험한다. [Problems 설명](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) | 현재 MySQL/MariaDB 폼은 오류 문장을 같은 폼의 description으로 다시 표시하고, JDBC 경로는 별도 오류 메시지를 낸다. 문제 목록·필드별 재시도 화면은 정적 확인에서 찾지 못했다. |
| 성공 | Test Connection 뒤 OK로 저장한 소스가 Database Explorer에 나타나며, 선택한 스키마를 introspection하고 `F4`로 기본 콘솔을 연다. 연결/세션 생성 시점은 테이블 열기·콘솔 실행·SQL 파일 첨부에 따라 다르다. [MySQL 후속 흐름](https://www.jetbrains.com/help/datagrip/2026.3/mysql.html) · [세션 계약](https://www.jetbrains.com/help/datagrip/2026.3/connecting-to-a-database.html) | Rocketbrain의 MySQL/MariaDB 프로필·콘솔은 별도 경로로 동작한다. 창에서 저장한 이름·스키마·세션이 Explorer와 콘솔로 이어지는지 현재 설치본에서 같은 입력으로 다시 확인해야 한다. |
| 재시작 | 프로젝트/전역 데이터 소스, 선택한 드라이버/스키마, 저장 정책에 따른 암호 수명, 마지막 창 배치와 연결 상태를 각각 확인한다. DataGrip은 시작할 때 연결을 열지 않고 캐시를 먼저 표시한다. [소스 저장](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html) · [시작 시 세션](https://www.jetbrains.com/help/datagrip/2026.3/connecting-to-a-database.html) | 현재 Rocketbrain 프로필은 `workspaceState`와 `SecretStorage`에 저장하고 저장 암호 여부는 불리언이다. 재시작 뒤 원본과 같은 비밀번호 수명·캐시 상태·프로젝트/전역 이동은 미검증이다. |

## 구현 순서와 완료 기준

1. **진입과 창:** Explorer 헤더·빈 화면·File 메뉴·단축키를 하나의 중앙 창에 연결한다. 공급자 선택 뒤에도 왼쪽 소스/드라이버 목록, 오른쪽 탭과 하단 동작의 위치가 유지되게 한다. 원본 설치본에서 각 진입·취소 화면을 관찰한 뒤 위치를 확정한다.
2. **MySQL/MariaDB 세로 경로:** 기존 연결 엔진을 재사용하면서 General→Options→SSH/SSL→Schemas→Advanced, 드라이버 상태, Test Connection과 Apply/OK/Cancel을 연결한다. 비밀번호 네 수명과 URL only 평문 경고는 실제 저장 동작까지 별도 판정한다.
3. **공급자 어댑터:** PostgreSQL·SQLite·DuckDB·MongoDB·Other JDBC를 같은 창에 옮기고 드라이버 설치/로컬 JAR, 인증, 파일 경로, read-only·지원 범위를 명시한다. [공식 29 Complete + 22 Basic 원장](datagrip-p0-topic-triage-20261202.json)의 각 공급자를 연결/탐색/실행/편집 네 단계로 따로 추적한다. 목록에 이름만 노출하는 일을 지원 완료로 판정하지 않는다.
4. **설치본 재생:** 원본 DataGrip과 Rocketbrain의 같은 시험 상태에서 새 소스·기존 소스, Test 성공/실패, Cancel·Apply·OK, 재시작을 직접 누른다. MySQL/MariaDB는 각각 실제 서버와 콘솔·그리드까지 이어 확인한다. 각 단계의 원본 화면 클릭과 Rocketbrain 설치본 결과가 모두 없으면 완료를 0으로 둔다.

다음 UI 구현 한 건으로는 **중앙 Data Sources and Drivers 창의 진입·좌우 구조·General과 Test/Apply/OK/Cancel**을 선택한다. 이 창이 없어 현재의 엔진 선택·설정·검사가 공급자마다 다른 팝업으로 갈라진다. SQL 결과 위치·그리드·트랜잭션과 View 설정은 [기존 화면 경로 대조](datagrip-ui-route-audit-20261202.md)의 다음 단계로 남긴다.
