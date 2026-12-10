# Desktop 0.181.0 결과 표 셀 메뉴

0.181.0은 결과 표 셀을 오른쪽 클릭하거나 Shift+F10을 눌렀을 때 나오는 메뉴를 원본 DataGrip과 같게 만든다.

## 원본 기록

DataGrip 2026.3에서 SQLite `people` 표 편집기와 콘솔 결과(`select * from people`)의 셀 메뉴를 열어 기록했다.

| 묶음 | 행 | 키 |
| --- | --- | --- |
| 1 | Edit | Enter |
| 1 | Show Record View | Ctrl+Shift+Enter |
| 1 | Open in Value Editor | Shift+Enter |
| 1 | Show Aggregate View | |
| 2 | Revert Selected | Ctrl+Alt+Z |
| 2 | Set Highlighting Language… | |
| 3 | Edit as SQL Expression | |
| 3 | Set SQL Expression › | |
| 3 | Load File… | |
| 4 | Copy | Ctrl+C |
| 4 | Change Data Extractor (CSV) | |
| 4 | Copy Aggregation Result (SUM) | Ctrl+Shift+C |
| 5 | Add Row | Alt+Insert |
| 5 | Delete Row | Ctrl+Y |
| 5 | Clone Row | Ctrl+D |
| 6 | Go To › | |
| 6 | Filter by › (표 편집기만) | |
| 6 | Full-Text Search… | Ctrl+Alt+Shift+F |
| 6 | Export Table to Clipboard | |
| 7 | Set Local Filter | |
| 7 | Local Filter By Cell Value | |
| 8 | Quick Documentation | Ctrl+Q |

하위 메뉴는 이렇다.

- Set SQL Expression: `NULL`(Ctrl+Alt+N), `NOW()`.
- Go To: Navigation Bar(Alt+Home), Database Explorer(Alt+Shift+B), DDL(Ctrl+Alt+B), Row…(Ctrl+G), 구분선 뒤 Related Rows, Open URL, Open File URI(모두 F4, 값에 따라 비활성).
- Filter by: `city IS NULL`, `city IS NOT NULL`, 구분선, 그다음 `=`, `<>`, `>`, `<`, `LIKE`, `NOT LIKE` 각각에 대해 셀 값 행(`city = 'Seoul'`, `city LIKE '%Seoul%'`)과 `...` 행.

눌러 본 동작은 이렇다.

- `city = ...`는 WHERE 칸에 `city = ''`를 넣고 커서를 따옴표 사이에 둔다. 바로 적용하지 않는다.
- Change Data Extractor는 "Data Extractors" 팝업을 연다. Built-in(SQL Inserts, SQL Updates, Where Clause, Skip Computed Columns, Skip Generated Columns), CSV(CSV, TSV, Pipe-separated, Semicolon-separated, Configure CSV Formats…), Scripted(CSV, HTML (groovy), HTML (js), JSON, Markdown, One-row, Pretty, Python-DataFrame, SQL-Insert-Multirow, SQL-Insert-Statements, XML), Go to Scripts Directory, 맨 아래 XLSX 안내 문구 순이다.
- Local Filter By Cell Value는 그 값의 행만 남기고, 열의 로컬 필터 아이콘에 표시가 붙는다. 필터 팝업에는 그 값만 체크돼 있다.
- Show Aggregate View는 오른쪽에 Value/Aggregates 패널을 열고 Aggregates 탭을 보인다.
- Clone Row는 맨 아래에 새 행을 만들고 자동 생성 키(id)는 `<null>`로 비운 채 나머지 값을 복사한다. 포커스는 새 행의 같은 열로 간다.

Copy, Copy Aggregation Result, Export Table to Clipboard는 사용자의 클립보드를 쓰므로 원본에서 누르지 않았다.

## 바뀐 점

| 대상 | 0.180.0 | 0.181.0 |
| --- | --- | --- |
| 셀 메뉴 행 | Copy Cell, Copy Row, View Record, Edit Cell, Open in Documentation Tool Window, Open in Value Editor, Edit as SQL Expression, Set SQL Expression ▸, Filter by ▸ | 원본의 22행과 구분선, 키 표시. 조건이 맞지 않는 행은 숨기지 않고 비활성으로 둔다. 원본에 없는 Copy Row와 View Record는 메뉴에서 뺐다(도구 막대에는 남음) |
| 하위 메뉴 | 메뉴 자리를 바꿔 그리고 ‹ Back으로 돌아감 | Set SQL Expression, Go To, Filter by가 행 옆에 따로 열린다. 마우스를 올리거나 오른쪽 화살표로 열고, Esc나 왼쪽 화살표로 부모 행으로 돌아간다 |
| Set SQL Expression | Current timestamp, Now, Generate UUID 같은 설명 이름 | 원본처럼 식 자체(`NULL`, `DEFAULT`, `NOW()`, `UUID()`)를 보이고 NULL과 DEFAULT에 키를 표시한다 |
| Filter by | Equals, Does not equal, Contains text, Is NULL, Is not NULL | 원본과 같은 `IS NULL`, `IS NOT NULL`, `=`, `<>`, `>`, `<`, `LIKE`, `NOT LIKE` 행과 `...` 행. 서버 필터에 NOT LIKE를 더했다 |
| Change Data Extractor | 없음 | 원본 순서의 Data Extractors 팝업. CSV, TSV, Pipe-separated, Semicolon-separated, JSON, Markdown을 고를 수 있고 고른 이름이 메뉴 행에 붙는다 |
| Export Table to Clipboard | 없음 | 고른 추출기로 결과 전체를 클립보드에 쓴다 |
| Copy Aggregation Result (SUM) | 없음 | 선택한 셀의 합계를 복사한다. Ctrl+Shift+C도 같다 |
| Clone Row | 없음 | 원본처럼 맨 아래에 값을 복사한 새 행을 만들고 생성 키는 비운다. Ctrl+D도 같다 |
| Local Filter By Cell Value | 없음 | 그 값의 행만 남기고 열 아이콘을 켠다 |
| Show Aggregate View | 없음 | 표 편집기 탭에서 옆 패널의 Aggregates 탭을 연다 |
| Full-Text Search… | 없음 | 기존 Full-Text Search 창을 연다 |
| 키 | Ctrl+Shift+Enter, Shift+Enter, Ctrl+D, Ctrl+Shift+C는 표에서 아무 일도 하지 않음 | 원본처럼 Show Record View, Open in Value Editor, Clone Row, Copy Aggregation Result |

## 남은 차이

- Set Highlighting Language…, Load File…, Navigation Bar는 비활성이다. DataGrip 모드에 탐색 막대가 없고 값 편집기에 언어별 강조와 파일 불러오기가 없다.
- Open in Value Editor는 편집할 수 있는 셀에서만 켜진다. 원본은 읽기 전용 값도 보여 준다.
- Show Aggregate View는 표 편집기 탭에서만 켜진다. Database Output 패널의 결과 표에는 옆 패널이 없다.
- Data Extractors의 Built-in 행, Configure CSV Formats…, Scripted의 CSV/HTML/One-row/Pretty/Python-DataFrame/SQL-Insert/XML, Go to Scripts Directory는 비활성이다. 추출기 출력 형식은 Rocketbrain이 정한 것이고 원본 스크립트 출력과 글자 단위로 비교하지 않았다.
- Copy(Ctrl+C)로 여러 셀을 복사할 때는 아직 고른 추출기를 쓰지 않는다.
- Filter by의 `...` 행에서 숫자 열은 따옴표 없이 넣는다. 원본은 글자 열만 기록했다.

## 설치본 결과

GitHub Actions 실행 48671655106의 설치 파일(제품 0.181.0, 확장 0.305.40)을 격리 폴더에 설치하고, MySQL 8.4 시험 원본으로 쿼리 결과(좁은 Database Output)와 F4 표 편집기(`qa_people`)에서 실제 마우스와 키로 확인했다. Copy, Copy Aggregation Result, Export Table to Clipboard는 사용자의 클립보드를 쓰므로 누르지 않았다.

| 확인 | 결과 |
| --- | --- |
| 쿼리 결과 셀 오른쪽 클릭 | 원본 순서의 행·구분선·키가 나오고, 읽기 전용 결과라 Edit, 행 동작, Revert Selected가 비활성이다. 포커스는 첫 활성 행(Show Record View)에 있다 |
| Go To 하위 메뉴(좁은 패널) | Navigation Bar(비활성), Database Explorer, DDL, Row…, 구분선, Related Rows·Open URL·Open File URI(F4, 비활성). 패널 오른쪽 끝에 붙고 부모 행 이름을 가리지 않는다 |
| Change Data Extractor | Data Extractors 팝업이 원본 순서로 열리고, TSV를 고르면 메뉴 행이 `Change Data Extractor (TSV)`가 되고 포커스가 셀로 돌아온다. 다시 CSV로 돌렸다 |
| 표 편집기 메뉴 | Filter by가 들어간 메뉴가 나온다. Set SQL Expression은 `name`(varchar) 열에서 `UUID()`를 보인다 |
| Clone Row, Ctrl+D | 값을 복사한 새 행이 맨 아래에 생기고 같은 열에 포커스가 간다. Shift+Space, Ctrl+Alt+Z로 되돌리면 행이 사라진다. 이때 포커스가 표 밖으로 빠졌다(0.182.0에서 고침) |
| Filter by | 15행(`name IS NULL`부터 `name NOT LIKE ...`까지). `name NOT LIKE '%Ada F4%'`는 서버에서 Lin QA만 남긴다. WHERE 칸에는 원본과 달리 `ESCAPE '='`가 붙었다(0.182.0에서 고침). `name = ...`는 `AND name = ''`를 붙이고 커서를 따옴표 사이에 둔다 |
| Local Filter By Cell Value | Ada F4 행만 남고 `name` 열 아이콘이 켜지며 포커스는 셀에 남는다 |
| Show Aggregate View | 옆 패널의 Aggregates 탭이 열린다 |
| Shift+Enter | 값 편집 창이 열리고 Escape로 닫으면 셀로 돌아온다 |
| Ctrl+Shift+Enter | 표 전체가 레코드 보기로 바뀌었다. 원본은 옆 패널의 Record 탭을 열고 그 열의 입력칸에 포커스를 둔다(0.182.0에서 고침) |

표 편집기 탭에서 한 번, 셀을 누를 때 이미 열려 있던 Data Extractors 팝업이 남아 있었다. 같은 순서로 다시 해 보았지만 재현되지 않았다. 0.182.0은 팝업 바깥을 누르면 언제나 닫히게 했다.
