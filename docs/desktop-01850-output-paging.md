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
