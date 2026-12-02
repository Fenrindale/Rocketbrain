# PostgreSQL 데이터 소스 창 구현 순서 (2026-12-03)

근거는 [원본 DataGrip 입력 관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)과 [원본·설치본 화면 대조](datagrip-postgresql-dialog-visual-gap-20261203.md)다. 원본은 빈 Home의 PostgreSQL 빠른 행에서, 설치본은 중앙 `New Data Source`에서 열었다. 같은 진입·창 크기·입력으로 비교한 결과는 아직 없다. 아래 항목은 실제 화면에 보인 구조와 현재 Rocketbrain 코드의 연결 가능성을 나눈 작업 계획이며, 원본의 미관찰 메뉴 결과나 서버 접속 결과를 추정하지 않는다.

## 현재 연결점

- `desktop/workbench/rocketbrainTitlebar.ts:1107`의 `openDataSourcesAndDrivers()`가 `rocketbrain.connections.dialogOpen`/`dialogAction` 세션을 사용한다. `:1257`은 왼쪽 Data Sources/Drivers와 공급자 목록, `:1323`은 오른쪽 제목·탭·필드, `:1414`는 Problems, `:1429`는 하단 작업을 그린다. Database Home 진입은 `:2652`에 있다.
- `desktop/workbench/rocketbrainWorkbench.css:1531`은 창 크기, `:1536`은 왼쪽 폭, `:1601`은 본문, `:1635`는 두 열 필드, `:1668`은 현재 본문 안의 Problems를 정한다.
- `src/db/data-source-dialog-session.js:127`은 PostgreSQL 신규 초안을 `New PostgreSQL`/`127.0.0.1`/포트 `5432`/DB `postgres`/비밀번호 `never`로 만든다. `:141`의 `edit`, `:167` 이후의 Test·Apply·OK, `:98`의 Cancel을 그대로 재사용할 수 있다. `src/db/jdbc-vscode.js:225`의 `dialogAdapter`가 기존 JDBC 프로필을 연결한다.

## 구현 단위와 실제 동작

| 순서 | 원본에서 관찰한 구조·조작 | 화면 수정 위치 | 현재 계약으로 가능한 범위 | 추가해야 할 계약 |
| --- | --- | --- | --- | --- |
| 1 | Home의 PostgreSQL 빠른 행을 누르면 공급자가 선택된 Data Sources and Drivers 창이 열림 | `rocketbrainTitlebar.ts` Database Home 구성(`:2652`)과 창 호출(`:1107`), Home CSS | `openDataSourcesAndDrivers({engine:'PostgreSQL'})`가 이미 초안을 만든다 | 원본 Home의 빠른 행 배치·탭 순서·Enter 실행·대화창 초점 검증. `All Data Sources` 목록은 관찰된 첫 화면만 우선 배치하고, 미지원 공급자는 실행 가능 상태로 표시하지 않음 |
| 2 | 왼쪽 세로 레일, 그 옆 Data Sources 제목·도구·`Project Data Sources` 목록, 아래 고정 Problems | `rocketbrainTitlebar.ts:1139-1142`, `:1257-1306`, `:1414`; `rocketbrainWorkbench.css:1536-1601`, `:1668` | 기존 `section`, `driver`, `select`, `add`, `duplicate`, `remove`와 `problem`/`selected.problems` 상태를 새 위치로 옮길 수 있다. 빈 Problems 제목은 항상 보이게 할 수 있다 | 레일의 나머지 아이콘이 여는 화면·전환 결과는 별도 원본 입력 관찰 뒤 연결. 단순 장식 클릭 대상은 만들지 않음. 뒤로/앞으로가 실제 선택 이력을 가지려면 세션 history 필요 |
| 3 | 상단 Name 입력, Color, Add comment; 그 아래 General 등 탭과 Save as Template | `rocketbrainTitlebar.ts:1323-1331`, `rocketbrainWorkbench.css:1609-1635` | Name은 `pendingPatch.name`→`dialogAction edit`가 지원한다. 다섯 탭 선택도 기존 `tab` 동작을 사용한다 | PostgreSQL Color·comment 저장은 `postgresEditable`, JDBC 프로필 직렬화/갱신/목록에 필드를 추가해야 한다. Template은 비밀정보 제외 규칙, 저장·선택·적용 동작을 새로 정의한 뒤 단추를 연결해야 한다 |
| 4 | General의 Driver, Connection type `default`/`URL only`, Authentication 메뉴 | `rocketbrainTitlebar.ts:1331-1346`, `.rb-datasources-fields` 재구성 | 현재 선택 공급자 이름과 승인된 JAR 정보는 표시할 수 있다. 실제 Driver 섹션 이동은 별도 `driver` 액션으로 가능하다 | Driver 드롭다운이 기존 프로필의 드라이버를 바꾸려면 승인 버전 선택과 새 드라이버 준비가 필요하다. URL only는 `connectionType`·`url`의 세션/저장 필드, 검증과 JDBC 연결 분기가 필요하다. Authentication은 현재 사용자·비밀번호 하나뿐이므로 다른 선택지는 백엔드 인증 계약을 구현한 뒤 보여야 한다 |
| 5 | Host+Port 한 행, User·Password·Save, Database, URL 한 행씩 정렬 | `rocketbrainTitlebar.ts:1235` 필드 생성, `:1331-1346`; `rocketbrainWorkbench.css:1635-1660` | Host·Port·User·Database 변경은 기존 `edit`/`jdbcAdapter.normalize`에 연결된다. 세로 라벨/입력과 Host+Port 묶음은 CSS/DOM 변경이다. 기본 모드의 URL 미리보기는 현재 초안 값에서 계산 가능하다 | URL 입력을 허용할 경우 입력 URL이 Host/Port/DB를 덮는 규칙, 저장/재열기, Test와 실제 연결에 동일하게 적용되는 파서가 필요하다. 현재 런타임 URL에는 TLS·스키마·시간 제한 등 추가 파라미터가 붙으므로 미리보기와 실제 연결의 관계를 분명히 해야 한다 |
| 6 | 기본 Name `postgres@localhost`, Host `localhost`, Password `<hidden>`, Save `Forever` | `data-source-dialog-session.js:127,238`; `rocketbrainTitlebar.ts:1339` | 이름은 관찰된 규칙으로 신규 초안에 설정 가능하지만 현재 드라이버 준비 전에는 User/JAR가 비어 있어 저장·Test는 실패할 수 있다. 비밀번호 표시는 실제 저장 상태와 연결해야 한다 | 현재 `postgresqlRoute()`는 인증서 없는 접속을 숫자형 loopback에만 허용하므로 `localhost`로 기본값을 바꾸려면 실제 연결 경로의 호스트 검증 정책도 함께 바꿔야 한다. `jdbcAdapter`는 비밀번호를 저장하지 않아 Forever 표시만 켜서는 안 된다. SecretStorage 보관·재사용·삭제와 `hasSavedPassword` 반환을 구현해야 한다 |
| 7 | Test Connection 왼쪽 아래, OK·Cancel·Apply 오른쪽 아래 | `rocketbrainTitlebar.ts:1143`, `:1429-1434`; Footer CSS | 네 작업은 이미 `test`/`ok`/`cancel`/`apply`에 연결된다. 버튼 위치·순서는 DOM/CSS로 고칠 수 있다 | 같은 입력으로 원본 버튼의 활성화/닫힘/오류 표시를 더 관찰하고, 설치본에서 Test가 승인 JAR·인증 입력·연결 결과를 정확히 반영하는지 확인해야 한다 |

## 우선 구현 절단면

1. **배치와 기존 계약 연결:** 빠른 PostgreSQL 진입, 왼쪽 목록·Problems, 상단 Name, 세로 입력 행, 하단 버튼 위치를 먼저 맞춘다. 기존 Test·Apply·OK·Cancel과 임시 수정 폐기 경로를 유지하고 실제 키보드 초점·Enter·Escape를 확인한다.
2. **연결 모델 확장:** URL only와 편집 URL, 인증 선택, 드라이버 선택을 저장·재열기·Test·실제 연결까지 한 계약으로 구현한다. 숫자 loopback과 `localhost` 기본값의 실제 네트워크 의미를 먼저 정해야 한다.
3. **프로필 부가 정보:** Color/comment, Template, 비밀번호 Forever를 각각 영속성·비밀정보 처리까지 구현한다. 원본의 미관찰 레일 항목·드라이버 메뉴 상세·추가 인증 방식은 입력 관찰을 끝낸 뒤 목록화한다.

## 완료 판정

- 원본과 설치본에서 동일하게 빈 Database Home→PostgreSQL→General→Cancel, 재열기, Test 실패/성공, Apply/OK 결과를 입력·화면·상태로 각각 기록한다. 원본은 설치 앱에 대한 Craft CLI 관찰, 설치본은 격리 프로필의 입력 시험을 사용한다.
- 화면 검사만으로 완료 처리하지 않는다. 신규/기존 프로필의 값·비밀번호 보관 정책·드라이버 버전·URL only 선택이 재시작 뒤에도 맞고, Test와 실제 연결이 같은 설정을 쓰는지 확인한다.
- 범용 공급자 목록의 표시와 연결 지원은 구분한다. 현재 중앙 창에서 실제 실행 가능한 공급자는 MySQL/MariaDB와 PostgreSQL 범위이며, 나머지 공급자는 각자의 독립 경로 또는 미지원 상태다.
