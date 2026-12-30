# 0.548.0 스키마, 루틴, 트리거, 인덱스, 외래 키의 Find Usages

Database Explorer에서 표·뷰·열뿐 아니라 스키마, 루틴, 트리거, 인덱스, 외래 키에서도 **Find Usages**를 쓸 수 있다. 데이터베이스에 저장된 뷰·루틴·트리거 안의 사용도 함께 찾는다. DataGrip 2026.3에서 MySQL 데이터 소스로 확인한 동작을 따른다.

## 찾는 대상

| 고른 줄 | 찾는 것 |
|---|---|
| 스키마 | 이름 앞에 붙은 스키마. `inventory.entries`, `call inventory.add_two()`, `use inventory` |
| 함수, 프로시저 | 호출, `drop`, `show create`. 이름이 같은 함수와 프로시저는 구별한다 |
| 인덱스 | `force index`, `use index`, `ignore index`, `drop index`, `alter table`의 `drop`·`rename index`. 다른 표의 같은 이름은 세지 않는다 |
| 트리거 | `drop trigger`, 다른 트리거의 `follows`·`precedes` |
| 외래 키 | 키 자체가 아니라 **키가 가리키는 표**의 사용. 원본도 같다 |
| 데이터 소스 | 결과가 없다고 알린다. 원본처럼 메뉴에는 없고 단축키로만 부른다 |

- `Alt+F7`은 Find 창에, `Ctrl+Alt+F7`은 작은 창에 결과를 보인다. `Ctrl+Alt+Shift+F7`은 찾을 범위를 묻는다.
- SQL 편집기에서 루틴이나 인덱스 이름에 커서를 두고 `Alt+F7`을 눌러도 된다.
- 표와 열을 찾을 때 `create table`의 `references` 뒤에 있는 표와 열도 이제 결과에 든다.

## 데이터베이스 안의 정의

결과는 종류별로 묶인다. 뷰는 `Usage in Views`, 함수와 프로시저는 `Usage in Routines`, 트리거는 `Usage in Triggers`, 다른 표의 외래 키는 `Usage in Database Schema`다. 결과를 열면 그 객체의 정의가 읽기 전용으로 열린다.

- MySQL과 MariaDB는 **연결된 데이터 소스**에서 정의를 읽는다. 연결되어 있지 않으면 새로 연결하지 않고, 정의는 찾지 않았다고 Find 창에 적는다.
- 보이는 스키마로 고른 스키마와 기본 스키마만 찾는다.
- 계정에 권한이 없어 읽지 못한 정의가 있으면 몇 개인지 적는다.
- 이름이 들어 있는 정의만 200개까지 읽는다. 더 있으면 그렇게 적는다.
- SQLite는 파일에 저장된 `create` 문장을 읽는다.
- 찾을 범위를 `Project Files`가 아닌 것으로 고르면 정의는 찾지 않는다.

## 원본과 다르거나 확인하지 못한 점

- PostgreSQL, H2, DuckDB 같은 다른 데이터베이스는 콘솔과 SQL 파일에서만 찾는다.
- 기본 키, 고유 키, check 제약의 줄은 원본의 결과를 보지 못해 메뉴를 꺼 두었다. 시퀀스와 열 권한도 다루지 않는다.
- 원본은 정의를 미리 읽어 두고 찾는다. 여기서는 찾을 때마다 서버에서 읽는다.
- 문자열로 만들어 실행하는 SQL 안의 이름은 찾지 않는다.
- 뷰의 정의는 서버가 정리해 둔 한 줄짜리 문장으로 보인다.
