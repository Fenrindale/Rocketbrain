# 0.572.0 데이터 소스의 Options 탭

`Data Sources and Drivers` 창의 **Options** 탭에서 연결이 어떻게 시작하고 언제 끊기는지, 무엇을 막는지 정한다. 순서와 이름은 DataGrip 2026.3을 따른다. 콘솔이 열린 데이터 소스도 이제 고치거나 이름을 바꿀 수 있다.

| 선택 | 하는 일 | 언제부터 듣나 |
| --- | --- | --- |
| Read-only | 바꾸는 문장을 보내지 않고, 표와 트리에서 고치지 못하게 한다 | 바로 |
| Transaction control | 새 콘솔의 거래 방식(Auto, Manual)과 격리 수준 | 다음에 여는 콘솔 |
| Time zone | 세션의 시간대 | 다음 연결 |
| Run keep-alive query each | 쉬는 연결에 그 간격으로 짧은 질의를 보낸다 | 바로 |
| Auto-disconnect after | 그 시간 동안 쓰지 않은 연결을 끊는다 | 바로 |
| Session control | MySQL과 MariaDB의 세션 나누기(전부터 있던 것) | 다음 연결 |
| Startup script | 연결할 때마다 먼저 실행할 문장들 | 다음 연결 |
| Auto sync | 콘솔에서 DDL을 실행한 뒤 트리와 완성을 다시 읽는다 | 바로 |

바꾼 것은 **Apply**나 **OK**를 눌러야 저장된다. 프로젝트의 데이터 소스는 프로젝트에, 모든 프로젝트가 쓰는 데이터 소스는 앱에 저장한다. 데이터 소스를 복제하면 함께 복사하고 지우면 함께 지운다.

## Read-only

- **콘솔**: `insert`나 `create table`처럼 바꿀 수 있는 문장은 보내지 않는다. 그 줄에 노란 세모가, 편집기 아래에 띠가 나온다. 띠의 **Execute**는 그 문장을 그대로 실행하고, **Copy**는 알림 글을 복사한다. 여러 문장을 실행하면 거기서 멈춘다.
- **표 탭**: 행 더하기·지우기·Submit과 `Tx` 목록이 꺼진다. 열려 있는 탭도 바로 바뀐다.
- **트리**: 아이콘에 자물쇠가 붙고 `Modify…`, `Drop…`, `New`의 객체들과 가져오기가 꺼진다. `Rename…`은 남아 있으며, 실행하기 전에 한 번 묻는다.
- **그 밖**: SQL 스크립트 실행을 거절하고, 정의 탭은 읽기 전용으로 연다.

서버의 세션을 읽기 전용으로 만드는 것은 아니다. `select 함수()`처럼 함수 안에서 쓰는 문장은 원본처럼 실행된다. 꼭 막아야 하는 서버라면 권한이 없는 계정을 쓴다.

## 끊김과 다시 연결

- 자동으로 끊긴 연결은 다음 문장을 실행할 때 저절로 다시 잇는다. 콘솔의 스키마, 거래 방식, 격리 수준은 그대로다. 임시 표와 세션 변수는 사라진다. 필요하면 시작 스크립트에 적는다.
- 커밋하지 않은 거래가 있거나 문장이 실행 중이면 끊지 않는다.
- keep-alive 질의는 사용으로 치지 않는다. 둘 다 켜져 있으면 정한 시간에 끊긴다.

## 시작 스크립트와 시간대

- 세미콜론으로 나눈 여러 문장을 받으며 8,000자까지다. 한 문장이 실패해도 나머지를 실행하고 연결한다. 원본은 실패를 알리지 않지만 Rocketbrain은 한 번 알린다.
- 콘솔과 표의 연결에서만 실행한다. 트리를 읽는 연결과 PostgreSQL의 실행 계획 연결에서는 실행하지 않는다.
- 시간대는 PostgreSQL, CockroachDB, MySQL, MariaDB, Oracle, H2, Firebird에서 고를 수 있다. MySQL에 시간대 표가 없으면 `+09:00`처럼 적는다.

## 콘솔이 열린 데이터 소스 고치기

- 이름, 폴더, 색, 설명만 바꾸면 연결을 그대로 둔다. 트리와 콘솔 탭의 이름만 바뀐다.
- 호스트나 사용자를 바꾸어도 저장된다. 열린 콘솔은 전의 서버에서 계속 일하고, 다음 연결부터 새 주소를 쓴다.
- 콘솔이 열린 MySQL 데이터 소스를 지우는 것과, 그 `Session control`을 바꾸는 것은 전처럼 거절한다.

## 원본과 다른 것

- 전의 MySQL 세션 설정(시작 문장, keep-alive, 유휴 시간)은 이 탭에 첫 값으로 나온다. Options를 한 번 저장하면 그때부터 이 탭의 값만 쓴다.
- 자동으로 끊긴 것을 다시 이을 때 격리 수준과 스키마까지 되돌린다. 원본에서 격리 수준이 남는지는 보지 못했다.

## 아직 되지 않는 것

- 보이지만 꺼져 있다: `Switch schema`, `Single database mode`, `Use session template`, `Warn when editing outdated DDL`, `Track databases/schemas creation and deletion`.
- 아직 없다: `Before connection`, `Session Templates`, `Virtual objects and attributes`, 내부 검사 간격, 소스마다 다른 `Code style`.
- MySQL과 MariaDB가 아닌 엔진의 `Session control`은 `Dedicated sessions`뿐이다.
- DuckDB, SQL Server LocalDB, DynamoDB Local에는 이 탭의 선택이 없다.
- 읽기 전용 소스의 쓰는 문장에 원본이 긋는 약한 밑줄은 없다. 실행할 때 막는다.

## 확인하지 못한 것

- 원본에서 MySQL 데이터 소스의 Options, 콘솔이 열린 소스의 삭제, 읽기 전용 소스에서 `Rename…`과 SQL 스크립트를 실행한 결과
- Oracle과 SQL Server의 실제 서버. 실제 연결로 확인한 것은 PostgreSQL, MySQL, MariaDB, H2다.

## 설치본 확인

[Windows x64 빌드 52990003526](https://github.com/Fenrindale/Rocketbrain/actions/runs/52990003526)의 격리 설치본에서 일회용 PostgreSQL 18.7 32건, MySQL 8.4.13 32건, 모두 **64건**을 확인했다. Read-only에서 막히는 것과 Execute, 끊긴 뒤의 다시 연결, 시작 스크립트와 시간대, Auto sync, 콘솔이 열린 채 이름을 바꾸는 것을 검사했다.

함께 묶어 공개하는 0.568.0부터 0.571.0까지 더하면 **189건**이다. 위의 건수는 모두 이 빌드에서 확인한 것이다.

주 메뉴의 순서, 이름, 단축키와 활성 상태는 0.567.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. 화면에서 도달할 수 없었던 Java의 **Convert Java to Kotlin**은 비활성으로 기록했다.
