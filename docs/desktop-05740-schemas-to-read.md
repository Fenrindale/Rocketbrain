# 0.574.0 읽을 스키마 고르기

데이터 소스에서 어느 스키마를 읽을지 고른다. PostgreSQL, SQL Server, Oracle, H2, HSQLDB, Derby, CockroachDB, ClickHouse와 직접 넣은 JDBC 드라이버에서 된다. 전에는 기본 스키마 하나만 읽었다. 화면과 규칙은 DataGrip 2026.3을 따른다.

고른 스키마는 표, 뷰, 루틴, 시퀀스, 형식까지 트리에 나오고, Search Everywhere도 그 스키마의 표를 찾는다. 콘솔의 완성은 전처럼 자기 연결로 다른 스키마를 읽으므로 여기서 고른 것과 관계없다.

## 어디서 고르나

| 곳 | 언제 적용되나 |
| --- | --- |
| 트리에서 데이터 소스 이름 뒤의 개수(`1 of 9`)를 누른다 | Enter나 목록 밖을 누를 때. **Esc는 버린다** |
| 데이터 소스나 그 아래 줄의 오른쪽 메뉴 **Tools › Manage Shown Schemas…** | 위와 같다 |
| `Data Sources and Drivers` 창의 **Schemas** 탭 | **Apply**나 **OK**를 누를 때 |

연결된 데이터 소스는 바로 다시 읽는다. 연결하지 않은 것은 다음에 연결할 때 읽는다.

## 규칙

| 줄 | 뜻 |
| --- | --- |
| **All schemas** | 서버의 스키마를 모두 읽는다. 서버 자신의 스키마도 들어간다 |
| **Default schema** | 연결한 사용자의 기본 스키마. 처음에는 이것만 켜져 있다 |
| 스키마 이름 | 그 스키마만. 나중에 서버에서 사라져도 규칙은 남는다 |
| **add pattern** | 정규식으로 고른다. 예: `sales_.*`. 이름 전체와 맞아야 한다 |

- 체크는 직접 고른 것, 가로줄은 다른 규칙 때문에 읽는 것이다.
- 모두 끄면 기본 스키마 하나로 돌아간다.
- 번개 표시는 서버 자신의 스키마다.
- 규칙은 다시 읽을 때마다 새로 맞춰 본다. `sales_.*`를 골라 두면 나중에 생긴 `sales_2027`도 나온다.

개수는 `읽은 수 of 서버에 있는 수`다. 모두 읽으면 수 하나만 나온다.

## 키

목록에서 위아래 화살표, Home, End, Page Up/Down으로 옮기고 Space로 켜고 끈다. 글자를 치면 그 이름으로 간다. 정규식 줄은 Delete로 지운다.

## 한도

- 한 번에 읽는 스키마는 200개, 표와 뷰는 모든 스키마를 합쳐 5,000개까지다. 넘으면 잘렸다고 표시한다.
- 직접 고르는 이름은 150개, 정규식은 20개까지다.

## 저장

고른 규칙은 이 컴퓨터의 작업 영역에 저장한다. 프로젝트 파일에는 쓰지 않는다. 데이터 소스를 지우면 함께 지운다.

## 원본과 다른 것

- 목록은 접속한 데이터베이스 안의 스키마만 보여 준다. 원본은 같은 서버의 다른 데이터베이스도 한 나무에 보여 준다.
- MySQL과 MariaDB는 전의 고르기 창을 그대로 쓴다.
- Firebird, SQLite, DuckDB, DynamoDB Local에는 고를 스키마가 없다.
- 원본의 `Expand All`, `Collapse All`은 데이터베이스가 한 단계뿐이라 두지 않았다.

## 아직 되지 않는 것

- Schemas 탭의 `Schema pattern`, `Object filter`, `Show internal system schemas`, `Show template databases`, 검색 칸
- 다른 데이터베이스를 한 데이터 소스에서 읽기

## 확인하지 못한 것

- 원본에서 H2, Oracle, SQL Server의 목록과 `Object filter`의 효과
- Oracle, SQL Server, ClickHouse의 실제 서버. 실제 연결로 확인한 것은 PostgreSQL과 H2다.

## 설치본 확인

이 버전은 0.577.0과 함께 묶어 공개한다. [Windows x64 빌드 53053559590](https://github.com/Fenrindale/Rocketbrain/actions/runs/53053559590)의 격리 설치본과 일회용 PostgreSQL 18.7에서 **24건**을 확인했다. 이름 뒤의 숫자와 트리 메뉴에서 연 목록, 정규식으로 나중에 생긴 스키마를 찾기, Data Sources and Drivers의 Schemas 탭과 Apply를 검사했다.
