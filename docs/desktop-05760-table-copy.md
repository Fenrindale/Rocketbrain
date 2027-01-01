# 0.576.0 표 복사와 가져오기: 구조까지 옮기기, Firebird와 DuckDB

`Copy Table to…`(`F5`)와 `Import Data from File(s)…`의 대상은 지금까지 MySQL, MariaDB, SQLite, PostgreSQL, H2, HSQLDB, Derby였다. 드라이버로 접속하는 엔진에서 `Data Only`를 끄면 기본키만 따라왔다. 이제 Firebird와 DuckDB에도 넣을 수 있고, `Data Only`를 끄면 표의 나머지 부분도 옮긴다.

## 같은 엔진 안에서

`from` 쪽에서 `Data Only`를 끄면 새 표에 다음이 들어간다. PostgreSQL, H2, HSQLDB, Derby, Firebird, DuckDB가 같다.

- 열의 형식, `not null`, 기본값, 주석, 계산 열의 식, 저절로 세는 열
- 기본키, 고유 키, 외래 키, 체크, 인덱스와 식 인덱스
- PostgreSQL은 배제 제약, `include`, 부분 인덱스, 연산자 클래스, 저장 매개변수, 인덱스와 제약의 주석도 옮긴다. 12 이상이어야 하고, 그 아래 버전에서는 `Data Only`를 쓰라고 알린다.

이름과 열을 바꾸면 이렇게 된다.

- 인덱스와 제약은 원래 이름을 쓴다. 이미 있는 이름이면 그 안의 표 이름을 새 표의 이름으로 바꾸고(`book_title_ix` → `book_2_title_ix`), 그래도 겹치면 번호를 붙인다. 엔진이 스스로 지은 이름은 옮기지 않는다.
- 열의 이름을 바꾸면 식, 체크, 키, 인덱스 안의 이름도 바뀐다. 문자열 안의 같은 글자는 그대로다.
- 옮기지 않는 열이 있어야 하는 부분은 빠진다. 무엇이 빠졌는지는 `DDL Preview` 아래의 `Not copied:`에 나온다.
- 자기 자신을 가리키는 외래 키는 새 표를 가리킨다. 다른 표를 가리키는 것은 같은 데이터 소스면 그대로 두고, 다른 데이터 소스면 대상 스키마에 그 이름의 표가 있을 때만 옮긴다.
- 저절로 세는 열은 원래 번호를 그대로 넣고, 가장 큰 번호 다음부터 이어 센다.
- PostgreSQL의 파티션 표는 보통 표가 된다. 트리거와 권한, 소유자는 옮기지 않는다.

## 다른 엔진으로

MySQL, MariaDB, SQLite도 한쪽에 올 수 있다. 어느 엔진에서나 뜻이 같은 것만 옮긴다.

| 부분 | 옮기는 것 |
| --- | --- |
| 열 | 이름, 바꾼 형식, `not null`, 주석 |
| 기본값 | 숫자, 역슬래시가 없는 글자, 시각 열의 지금 시각(SQLite 제외) |
| 키 | 기본키, 고유 키, 외래 키. 가리키는 표가 대상에 있어야 한다 |
| 인덱스 | 열로만 된 인덱스와 그 방향 |
| 계산 열, 저절로 세는 열 | 값만. 보통 열이 된다 |

- 체크, 식 인덱스, 부분 인덱스, 계산 열의 식, 세는 규칙은 옮기지 않고 `Not copied:`에 적는다.
- 대상이 받지 않는 외래 키의 동작도 거기에 적는다. DuckDB는 `on delete cascade` 같은 동작을 받지 않고 Derby는 `on update`에 `restrict`만 받는다.
- 긴 글이나 바이트 열처럼 대상의 인덱스에 들어갈 수 없는 형식이면 그 키와 인덱스를 뺀다.
- 드라이버 엔진에서 MySQL이나 MariaDB로 갈 때 형식을 다시 정했다. 지금까지는 `numeric(10, 2)`가 `bigint`가 되어 소수가 든 행이 거절됐고, `varchar(20)`은 `tinytext`, `timestamp`는 `text`가 됐다. 이제 `decimal(10, 2)`, `varchar(20)`, `datetime(6)`이다. SQLite에서 갈 때는 원본이 제안하는 형식 그대로다.
- 시간대가 든 시각은 시간대까지 옮긴다. 시간대 형식이 없는 Derby와 MySQL에서는 글자로 넣는다.

## Firebird와 DuckDB에 넣기

- 표, 표 폴더, 스키마에서 `Import Data from File(s)…`를 쓰고, `Copy Table to…`의 대상으로 고를 수 있다. Firebird에는 스키마가 없어서 창에 `default` 하나만 보인다.
- Firebird는 표를 만든 것이 커밋된 뒤에야 그 표에 넣을 수 있다. 그래서 행을 넣다가 실패하면 빈 표가 남고, 그 표를 확인하라고 알린다.
- DuckDB는 한 행을 거절하면 그 작업을 모두 되돌린다. 그래서 `Write errors to file`을 켜 두어도 서버가 거절한 행이 있으면 아무것도 들어가지 않고, 창이 그렇게 알린다. 형식이 맞지 않는 값은 보내기 전에 걸러 파일에 적는다.
- DuckDB는 직접 만든 드라이버 소스의 주소가 `jdbc:duckdb:`로 시작할 때다. 다른 드라이버 소스에는 여전히 넣을 수 없다.

## 미리 본 것과 실제로 하는 일

창을 연 뒤 원래 표의 정의나 대상의 이름이 바뀌어 실제 문장이 `DDL Preview`와 달라지면, 아무것도 만들지 않고 다시 보라고 알린다. 드라이버 엔진에 넣기 전에는 지금처럼 한 번 더 묻는다.

## 확인하지 못한 것과 제한

- Oracle과 SQL Server에는 여전히 넣을 수 없다. 시험할 서버가 없다. 드라이버로 접속하는 다른 엔진(ClickHouse 등)도 같다.
- 드라이버로 접속하는 엔진에서 `Data Only`를 껐을 때 원본 DataGrip이 무엇을 옮기고 이름을 어떻게 짓는지는 보지 못했다. 이름을 짓는 규칙과 `Not copied:`는 Rocketbrain의 것이다.
- 자기 표를 가리키는 외래 키는 행을 다 넣은 뒤에 만든다. DuckDB와 MySQL, MariaDB는 그렇게 하지 못해서, 가리키는 행이 뒤에 나오면 복사가 멈춘다. 그때는 `Data Only`를 쓴다.
- Firebird는 초의 소수를 네 자리까지만 가진다. 그 아래는 잘린다.
- PostgreSQL의 `numeric`처럼 자릿수가 없는 형식은 MySQL과 MariaDB에서 `decimal(65, 30)`이 된다.

## 설치본 확인

이 버전은 0.577.0과 함께 묶어 공개한다. [Windows x64 빌드 53053559590](https://github.com/Fenrindale/Rocketbrain/actions/runs/53053559590)의 격리 설치본에서 PostgreSQL 18.7과 Firebird 5.0.4 31건, H2 2.6.260과 DuckDB 2.0.1 30건, 모두 **61건**을 확인했다. `Data Only`를 끈 복사의 문장과 `Not copied:`, 서버에 남은 제약과 행, 이름이 겹치는 두 번째 복사, CSV 파일 가져오기를 검사했다.
