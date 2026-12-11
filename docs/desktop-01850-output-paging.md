# Desktop 0.185.0 쿼리 결과 페이지 막대와 편집할 수 없는 결과의 도구 막대

0.185.0은 Database Output 쿼리 결과에 원본 DataGrip의 떠 있는 페이지 막대를 넣고, 편집할 수 없는 결과에서는 원본처럼 편집 묶음, Tx, DDL을 도구 막대에서 뺀다.

## 원본 기록

DataGrip 2026.3의 SQLite 콘솔에서 `WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT x, x*2 AS y FROM c;`를 실행하고 UI 트리와 화면으로 기록했다.

- 계산한 결과라 편집할 수 없을 때 도구 막대는 Switch to Table, Switch to Chart | Reload Page, Table Result Auto Refresh, Cancel Running Statements | Pin Tab, Find on Current Page, Table Result Local Filter, Record View, Table Coloring Options, Show Geo Viewer다. Add Row부터 Submit까지, Tx, DDL은 비활성이 아니라 아예 없다. 오른쪽 묶음은 같다.
- 표 아래 가운데에 떠 있는 막대: First Page, Previous Page, `1-500 ▾`, `of 501+`, Next Page, Last Page | More(⋮). 첫 쪽에서는 First Page와 Previous Page가 비활성이다.
- `1-500 ▾`: Page Size 머리글, 10, 100, 250, ✓500 Default, 1,000, All, Custom… | Set as Default.
- `of 501+`를 누르면 수를 세어 `of 1,200`이 된다.
- More(⋮): Move This Paging To Left, Move This Paging To Right, Move This Paging To Editor Toolbar.
- 행이 한 쪽에 다 들어가면 `3 rows ▾ | ⋮`만 보인다.

## 바꾼 것

| 항목 | 0.184.0 | 0.185.0 |
| --- | --- | --- |
| 쿼리 결과 페이지 | 표 위 Disable Paging 단추, 떠 있는 `Previous Page`, `Page 1 of 1 · N captured rows`, `Next Page`, `Rows` 선택 상자 | 떠 있는 First Page, Previous Page, `1-500 ▾`, `of 501+`, Next Page, Last Page, ⋮. 한 쪽이면 `N rows ▾ ⋮`. Disable Paging은 원본에 없어 뺐다 |
| 기본 쪽 크기 | 200 | 설정의 Page size(기본 500). 쿼리는 500행까지 받으므로 500행을 다 받으면 `of 501+` |
| 쪽 크기 팝업 | 선택 상자 | Page Size 머리글, 10, 100, 250, 500 Default, 1,000, All, Custom…(비활성), 구분선, Set as Default. Set as Default는 설정의 Page size를 바꾼다 |
| ⋮ | 없음 | Move This Paging To Left, Right, Editor Toolbar(지금 자리에 따라 Center). 고른 자리는 설정에 저장된다 |
| Open Client in Editor | 클라이언트 단추 앞 | 원본처럼 클라이언트 단추 뒤 |
| 편집할 수 없는 결과의 도구 막대 | Add Row부터 Submit까지, Tx, DDL이 비활성으로 남음 | 원본처럼 없다. 한 표에서 온 결과는 그대로 보인다 |

## 남은 차이

- `of 501+`(Count Rows)는 비활성이다. 원본은 쿼리를 다시 실행해 수를 센다.
- 쿼리는 500행까지만 받으므로, 쪽 크기를 1,000이나 All로 해도 받은 500행까지만 보이고 Next Page로 501행부터 가져오지 못한다.
- Custom…은 비활성이다.
- 쿼리 결과의 Reload Page와 Auto Refresh는 아직 비활성이다. 원본은 쿼리를 다시 실행한다.

## 시험

- `test/results.test.js`: 500행을 다 받은 결과의 `1-500 ▾`, `of 501+`, 단추 순서와 비활성 상태, 쪽 크기 팝업 행, 100행으로 바꾼 뒤 Next Page, Last Page, First Page, Set as Default 켜짐, ⋮ 행, 두 행 결과의 `2 rows ▾`. 편집할 수 없는 결과의 도구 막대에 편집 묶음, Tx, DDL이 없는 것. 클라이언트 단추 바로 뒤가 Open Client in Editor인 것.
- `test/data-editor-viewer-settings.test.js`: 설정의 Page size가 결과 화면으로 가고, 잘못된 값은 500이 되는 것.

## 설치본 결과

설치본 0.185.0(확장 0.305.44)을 새 QA 상태(`s27-db`)에서 MySQL 8.4 QA 콘솔로 열고, 460px Database Output에서 실제 CDP 마우스와 키로 눌렀다. 1,024행을 내는 `SELECT p1.id, p2.id AS b FROM qa_people p1, … qa_people p10`을 실행했다.

| 확인 | 결과 |
| --- | --- |
| 떠 있는 막대 | 표 아래 가운데에 First Page(비활성), Previous Page(비활성), `1-500 ▾`, `of 501+`(비활성), Next Page(비활성), Last Page(비활성), ⋮. Disable Paging 단추는 없다 |
| 도구 막대 | Add Row부터 Submit까지, Tx, DDL이 없다 |
| 쪽 크기 팝업 | Page Size, 10, 100, 250, `500 Default ✓`, 1,000, All, Custom…(비활성), 구분선, Set as Default(비활성) |
| 100행 쪽 | `1-100 ▾`, Next Page로 `101-200 ▾`(첫 행 101), Last Page로 `401-500 ▾`, First Page로 `1-100 ▾` |
| Set as Default | 100에서 누르면 다시 연 팝업이 `100 Default ✓`이고 Set as Default가 비활성 |
| ⋮ | Move This Paging To Left, Right, Editor Toolbar. Left를 고르면 막대가 왼쪽 끝으로 가고, 다시 연 ⋮은 Right, Center, Editor Toolbar. Center로 돌아온다 |

설치본에서 찾은 것:

- Last Page와 First Page를 누르면 그 단추가 비활성이 되면서 포커스가 문서 본문으로 빠졌다. 0.186.0에서 표 칸으로 돌려준다.
- 막대 자리를 바꾼 직후 ⋮을 다시 누르면 설정이 바뀌어 다시 그려지면서 팝업이 곧바로 닫혔다. 0.186.0에서는 같은 결과의 갱신이면 도구 막대, 페이지 막대, Output 창 팝업을 닫지 않는다.
- 500행을 넘는 결과는 받은 500행을 보여 준 뒤 콘솔 세션을 닫는다(`Session closed; reconnect explicitly before running another statement.`). 이전부터 그랬고, Next Page로 501행부터 가져오지 못하는 것과 같은 원인이다. 원본은 세션을 유지하고 다음 쪽을 가져온다.
- 세션이 닫혀 두 행 결과의 `N rows ▾` 막대는 설치본에서 보지 못했다. 렌더러 시험으로만 확인했다.
- 같은 콘솔에서 `WITH RECURSIVE` 쿼리는 결과도 오류도 Database Output에 나오지 않았다. 따로 조사한다.
