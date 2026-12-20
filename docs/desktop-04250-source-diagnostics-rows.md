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

설치본 확인 전.
