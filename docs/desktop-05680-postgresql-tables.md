# 0.568.0 PostgreSQL의 표와 뷰 만들기·고치기

DataGrip 2026.3의 `Create`·`Modify` 창이 PostgreSQL에서도 열린다. 지금까지는 MySQL, MariaDB, SQLite만 되었다.

## 여는 곳

- Database Explorer의 행 메뉴와 `Alt+Insert`: `New`의 Table, View, Materialized View, Column, Unique Key, Foreign Key, Index, Check
- `Modify …`(`Ctrl+F6`): 표, 뷰, materialized view, 열, 키, 외래 키, 인덱스, 체크. 부분에서 열면 그 부분이 먼저 골라져 있다.
- PostgreSQL 콘솔과 SQL 파일: 캐럿이 놓인 표·뷰·열의 `Ctrl+F6`, `File > New`의 Column·Index·Table·View

콘솔에서 `Rename…`(`Shift+F6`)은 이제 드라이버로 연결한 다른 엔진에서도 된다. 그 엔진에 이름을 바꾸는 문장이 있어야 한다.

## 칸

| 고른 것 | 칸 |
| --- | --- |
| 표 | Name, Comment, Persistence, Partition Key, Options, Access Method, Tablespace, Owner |
| 열 | Name, Comment, Data Type, Not Null, Default Expression, Generated Always As, Storage, Identity, Min, Max, Step, Cache Size, Cycled |
| 키 | Name, Comment, Primary, Deferrable, Defined With Period, Initially Deferred, Not Enforced, Not Validated, Columns |
| 외래 키 | Name, Comment, Target Table, Columns, 키와 같은 다섯 상자, On Delete, On Update, Match Type |
| 인덱스 | Name, Comment, Unique, Nulls Not Distinct, Columns(Order, Collation, Operator Class), Condition, Include Columns, Access Method, Tablespace, Options |
| 체크 | Name, Comment, No Inherit, Not Enforced, Not Validated, Predicate |
| 뷰 | Name, Comment, Check Option, Owner, Source Text |
| Materialized view | Name, Comment, Options, Tablespace, Owner, Source Text |

- 형식, 소유자, 테이블스페이스, 접근 방법의 후보는 서버에서 읽는다. 직접 만든 형식도 나온다.
- 열의 이름을 바꾸면 키, 인덱스, 외래 키가 따라간다.
- 이름이나 주석만 바꾼 제약 조건은 그대로 두고 이름과 주석만 바꾼다. 다른 것을 바꾸면 지우고 다시 만든다.

## 문장

아래쪽 `Preview`에 실행할 문장이 보인다. 문장의 모양과 순서는 원본에서 기록한 것을 따랐다.

- `OK`를 누르면 **모든 문장이 한 거래로 실행된다**. 하나라도 실패하면 아무것도 바뀌지 않고, 창이 서버의 말을 보여 주며 열려 있다.
- Materialized view의 질의를 바꾸면 지우고 다시 만든다. 이때 인덱스와 그 주석, 다른 사용자에게 준 권한도 다시 만든다. 이 뷰를 읽는 다른 뷰가 있으면 서버가 거절한다.
- 이미 있는 열에서 `Identity`만 켜면 시퀀스를 만들어 기본값으로 붙인다. `Generated Always As`에서 `IDENTITY_…`를 고르면 identity 열이 된다.

## 원본과 다른 것

- 원본은 외래 키를 새로 더할 때 이름 없는 `create sequence "";`를 함께 썼다. 틀린 문장이라 쓰지 않는다.
- 지울 열을 쓰는 인덱스와 제약 조건은 열보다 먼저 지우고, 자기 표를 가리키는 외래 키는 키보다 먼저 지운다. 그래야 서버가 받는다.
- 인덱스의 이름만 바꾸면 `alter index … rename to`를 쓴다.
- `Options` 칸이 인덱스에도 있다. 원본의 창에서는 보지 못했다.

## 되지 않는 것

- PostgreSQL 12보다 오래된 서버. 창이 그렇게 말한다.
- 표의 파티션을 만들거나 바꾸는 것, 배제 제약(EXCLUDE)을 새로 만드는 것. 이미 있는 것은 보이고, 배제 제약은 이름과 주석을 바꿀 수 있다.
- 보통 열을 계산되는 열(`STORED`, `VIRTUAL`)로 바꾸는 것. PostgreSQL에 그런 문장이 없다.
- 표와 뷰의 권한(Grants) 고치기, `Modify Schema…`, Sequence·Operator 같은 다른 객체 만들기, materialized view의 인덱스를 창에서 고치기
- 트리거 만들기. 원본의 PostgreSQL 창에도 없다.
- Oracle, SQL Server, H2 등 다른 엔진의 `New`·`Modify`

## 확인하지 못한 것

- `Generated Always As`, `Storage`, `Persistence`, `Match Type`의 나머지 선택지를 원본에서 보지 못했다. PostgreSQL의 말에서 이름을 지었다.
- 원본이 이미 있는 열의 `Identity`를 켜고 끌 때 쓰는 문장을 보지 못했다.
- 문장은 실제 PostgreSQL 서버 한 판에서 돌려 보았다. 다른 판에서만 되는 것(예: `Not Enforced`)은 그 서버가 받을지 말한다.

## 설치본 확인

이 버전은 0.572.0과 함께 묶어 공개한다. [Windows x64 빌드 52990003526](https://github.com/Fenrindale/Rocketbrain/actions/runs/52990003526)의 격리 설치본과 일회용 PostgreSQL 18.7에서 **22건**을 확인했다. 표·뷰·materialized view를 만들고 고치는 창, 실행하기 전의 문장, 서버에 남은 결과, 거절된 문장 뒤의 창을 검사했다.
