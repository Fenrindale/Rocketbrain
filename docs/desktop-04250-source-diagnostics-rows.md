# Desktop 0.425.0: the Diagnostics rows of a data source

DataGrip 모드 Database Explorer에서 데이터 소스 줄 메뉴의 Diagnostics ▸가 원본과 같은 줄을 같은 자리에 둔다. 우리에게 없던 Dump Metadata Model과 Clear Stored Sources가 생기고, 할 수 없는 일이라 꺼져 있다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-19와 2026-12-20에 observe.sqlite와 fixture.maria의 메뉴를 열어 보았다. 누르지는 않았다.

- Diagnostics ▸: Dump Metadata Model, Generate Introspector Diagnostic Files, Show JDBC Log Settings…, 구분선, Force Refresh(Ctrl+Shift+F5), Forget All Cached Schemas, Clear Stored Sources, 구분선, Diagnostic Mode.
- 두 데이터 소스에서 같았다. 앞서 우리가 기록해 둔 메뉴에는 Dump Metadata Model과 Clear Stored Sources가 없었다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebarMenu.ts: 데이터 소스 메뉴의 Diagnostics에 Dump Metadata Model(맨 위)과 Clear Stored Sources(Forget All Cached Schemas 다음)를 꺼진 줄로 넣는다.

## 원본과 다른 점과 내가 정한 것

- 새 두 줄과 Show JDBC Log Settings…, Forget All Cached Schemas, Diagnostic Mode는 꺼진 채다. 원본에서 누른 결과를 보지 않았다. Generate Introspector Diagnostic Files와 Force Refresh만 움직인다.

## 시험

- test/db-source-diagnostics-rows.test.js: 데이터 소스 줄의 Diagnostics 줄 순서, 구분선, 꺼진 줄.

## 설치본 결과

Windows 설치본 0.425.0(커밋 43f5e340)을 프로필 s160으로 띄워 DataGrip 모드 데이터 소스 메뉴의 Diagnostics를 확인했다.

- DataGrip 모드(qa-0403/dg): Database Explorer에서 local.sqlite 줄 메뉴의 Diagnostics ▸가 원본과 같은 줄과 구분선으로 열렸다. Dump Metadata Model, Generate Introspector Diagnostic Files, Show JDBC Log Settings…, 구분선, Force Refresh(Ctrl+Shift+F5), Forget All Cached Schemas, Clear Stored Sources, 구분선, Diagnostic Mode.
- 켜진 줄은 Show JDBC Log Settings… 하나였다. 이 줄은 이름이 같은 우리 명령에 닿는다. 눌러 보니 "JDBC Log Settings" 창이 이 데이터 소스에서는 드라이버 로그를 쓸 수 없다는 안내와 꺼진 칸으로 열렸고 Close로 닫혔다. 위 "원본과 다른 점과 내가 정한 것"에서 이 줄을 꺼진 줄로 적은 것은 틀렸다.
- Generate Introspector Diagnostic Files와 Force Refresh는 local.sqlite를 펼쳐 연결한 뒤에도 꺼져 있었다. 두 명령은 연결된 MySQL/MariaDB 데이터 소스에서만 켜진다. SQLite 데이터 소스에서 원본이 이 두 줄을 켜는지는 보지 않았다.
- Dump Metadata Model, Forget All Cached Schemas, Clear Stored Sources, Diagnostic Mode는 꺼져 있었다.
- 주 메뉴 세기는 IntelliJ IDEA 423/103, DataGrip 256/63이다(합계 675). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 37개, DataGrip 26개로 그대로다.
- 주 메뉴의 켜진 행은 Java 423개(꺼짐 103), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
