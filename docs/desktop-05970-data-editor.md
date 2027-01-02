# 0.597.0 데이터 편집기

`JOIN`이 있는 쿼리의 결과를 고칠 수 있고, `Settings > Database > Data Editor and Viewer`의 줄이 두 개만 빼고 모두 일한다. 셀, 붙여넣기, 내보내기와 가져오기에도 DataGrip 2026.3에 있던 것을 더했다.

## JOIN의 결과 고치기

`select b.id, b.title, s.id as shelf_id, s.label from book b join shelf s on …`처럼 테이블의 기본 키가 모두 결과에 있으면 그 테이블의 셀을 고칠 수 있다.

- 한 테이블의 같은 행이 표의 여러 줄에 나오면, 고친 값이 그 줄 모두에 바로 나온다. `Revert`도 모두에서 되돌린다.
- 서버에는 테이블의 행 하나에 `UPDATE` 하나만 간다.
- `Submit`은 먼저 `DML Preview`에서 문장을 보여 주고, 거기서 `Submit`을 눌러야 보낸다. 미리 보기를 끄면 바로 보낸다.

다음은 읽기 전용이고, 고치려고 하면 까닭이 나온다.

- 기본 키가 다 들어 있지 않은 테이블의 셀. 빠진 키 열의 이름이 나온다.
- 기본 키 열. 바깥쪽 조인에서 짝이 없어 키가 비어 있는 줄
- 같은 이름의 열이 둘인 결과, 같은 테이블이 두 번 나오는 쿼리, `DISTINCT`, `GROUP BY`, 하위 쿼리, 뷰, 식이 든 쿼리
- 드라이버가 열의 테이블을 알려 주지 않는 결과. DuckDB의 조인이 그렇다.

행을 더하거나 지울 수는 없다. 한 번에 500행까지 보낸다.

DataGrip은 키의 일부나 화면에 보이는 아무 열로 행을 찾기도 한다. 그러면 다른 행까지 바뀔 수 있어서 그렇게 하지 않는다.

### 고친 잘못

0.312부터 0.577까지는 PostgreSQL, Derby, CockroachDB에서 `select shelf_id as id, title from book`처럼 다른 열에 키의 이름을 붙인 결과를 고치면 **다른 행이 바뀔 수 있었다.** 드라이버가 별명을 열의 이름으로 알려 주기 때문이었고, 0.582.0에서 고쳤다. 열의 원래 이름을 문장에서 찾고, 분명하지 않으면 읽기 전용이다.

## 설정

설정 이름은 모두 `rocketbrain.database.dataEditor.`으로 시작한다.

| 줄 | 이름 | 처음 값 |
| --- | --- | --- |
| Result set prefetch size | `prefetchSize` | 100 |
| Maximum number of bytes loaded per value | `maxBytesPerValue` | 204800 |
| Show first … data rows in preview | `showFirstRows`, `previewRows` | 켬, 10 |
| Automatically detect binary values | `detectBinaryText`, `detectBinaryUuid` | 켬, 켬 |
| Enable immediate completion in grid text cells | `immediateCompletion` | 켬 |
| Display temporal data in time zone | `timeZone` | 빈칸 |
| Sort tables by numeric primary key | `sortByPrimaryKey`, `primaryKeyOrder` | 끔, Ascending |
| Add columns to sorting | `addColumnsToSorting` | Alt+Click |
| Enable editing for queries with JOIN clauses | `editJoins` | 켬 |
| Show DML preview before submitting changes … | `joinDmlPreview` | 켬 |
| Allow opening | `openHttpsLinks`, `openHttpLinks`, `openFileLinks` | 끔 |
| If no protocol is specified, assume HTTP for URLs | `assumeHttp` | 끔 |

- **한 값의 크기**: 글자와 바이트만 자르고 숫자와 날짜는 자르지 않는다. 자른 값은 앞부분과 전체 크기를 보여 준다. MySQL과 MariaDB의 값은 늘 전부 읽는다.
- **prefetch**: JDBC 드라이버로 읽는 데이터 소스에만 쓰인다. SQLite, MySQL, MariaDB는 각자의 방식으로 읽는다.
- **바이너리**: 열의 값이 모두 글자이거나 모두 UUID일 때만 그렇게 보여 주고, 열 이름 뒤에 `(Text)`나 `(UUID)`를 붙인다. 저장된 값은 바이트 그대로다.
- **시간대**: 시간대가 있는 값만 바꿔 보여 준다.
- **링크**: 켠 종류의 링크는 셀을 누르면 열린다. 모두 꺼져 있어도 `F4`로는 열 수 있다.

두 줄은 꺼 둔 채로 남겼다.

- `Show geometry values as hex strings`: 도형 값은 서버가 준 글자 그대로 나온다. 고를 다른 모양이 없다.
- `Edit array values as text`: 배열은 늘 글자로 고친다. 끌 수 있는 다른 편집기가 없다.

## 셀

- `Load Full Cell`: 잘린 값의 나머지를 읽는다. 행을 기본 키로 찾으므로 키가 결과에 없으면 읽지 못한다. 값 하나에 16 MiB까지다.
- `Load File…`: 파일의 내용을 셀에 넣는다. 보내기 전까지는 다른 수정과 같다. 글자는 900 kB, 바이트는 450 kB까지고, 글자는 UTF-8이나 UTF-16이어야 한다.
- `Compare Cells`: 셀을 정확히 두 개 골랐을 때 메뉴에 나오고, 두 값을 비교 편집기에서 연다.
- 외래 키 열의 완성에 가리키는 테이블의 값도 나온다. 200개까지고 2초 안에 오지 않으면 표에 있는 값만 나온다. 이 값은 콘솔의 세션으로 읽으므로, 바로 그때 콘솔에서 문장을 실행하면 콘솔이 바쁘다고 할 수 있다.
- 고른 `Change Display Type`을 데이터 소스와 열마다 기억한다.
- `Paste Format`: 붙여 넣는 글자를 `Settings > Database > CSV Formats`의 형식으로 읽는다. `As Copied`는 전처럼 탭으로 나눈다. 고른 것은 그 결과 창을 닫을 때까지 남는다.

## 표

- 행을 다시 읽는 동안 표 가운데에 도는 표시가 나오고 전의 행은 그대로 보인다.
- `Auto Refresh > Custom…`에 초를 적는다. `0`은 끈다. 자동 새로 고침이 한 번만 돌고 멈추던 잘못도 고쳤다.
- `Table Coloring Options > Color Boolean Columns`, 탭과 메뉴의 아이콘, `Go To > Navigation Bar`
- `Copy Query to Console`: 같은 데이터 소스의 새 콘솔에 쿼리를 넣는다. 있던 콘솔에는 쓰지 않는다.

## 내보내기와 가져오기

- `Skip Computed Columns`와 `Skip Generated Columns`를 고를 수 있고 고른 것이 남는다. 복사와 내보내기에 함께 쓰인다.
- Excel 파일의 둘째 시트 `Query`에 쿼리가 들어간다. `Output query to separate sheet`로 뺀다.
- `Export Data`의 미리 보기에 형식에 맞는 색이 있다.
- `Import Data`가 `.xlsx` 파일을 받는다. 시트를 고르고, 첫 행이 이름인지 정한다.
  - 수식은 파일에 저장된 마지막 결과를 쓴다. 저장된 결과가 없거나 오류가 든 셀이 있으면 가져오지 않는다.
  - 숨긴 시트는 나오지 않는다. 열 200개, 셀 하나에 128 KiB까지다.

## 확인한 것과 아닌 것

조인은 실제 MySQL, MariaDB, PostgreSQL, H2, HSQLDB, Derby와 SQLite 파일에서 시험했다. DuckDB의 조인은 읽기 전용으로 남는다. 잘린 값은 JDBC로 읽는 다섯 엔진과 SQLite에서, 외래 키의 값은 이것과 MySQL, MariaDB에서 시험했다. Oracle, SQL Server, CockroachDB, ClickHouse, Firebird에서는 시험하지 않았다.

원본에서 보지 못해 짐작으로 정한 것:

- 링크를 켠 뒤 셀을 눌렀을 때의 움직임
- `Show first`를 껐을 때의 미리 보기. 여기서는 미리 보기를 권하지 않는다.
- `Copy Query to Console`이 여는 콘솔, `Compare Cells`가 나오는 자리

여기에 없는 것: 스크립트로 만든 추출기(`Go to Scripts Directory`), `Set Highlighting Language…`, 편집기 안 결과의 옆 패널.

## 설치본 확인

[Windows x64 빌드 53267265770](https://github.com/Fenrindale/Rocketbrain/actions/runs/53267265770)의 격리 설치본과 실제 PostgreSQL에서 **16건**을 확인했다. 조인의 결과를 고쳐 `Submit`으로 보내는 것, 잘린 값을 모두 읽는 것, 설정의 줄을 검사했다. 엑셀 파일을 가져오는 것과 외래 키의 값은 소스 시험까지만 했다.

함께 묶어 공개하는 0.593.0부터 0.596.0까지 더하면 **125건**이다. 위의 건수는 모두 이 빌드에서 확인한 것이다.

주 메뉴의 순서, 이름, 단축키와 활성 상태는 0.592.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. 화면에서 도달할 수 없었던 Java의 **Convert Java to Kotlin**은 비활성으로 기록했다.
