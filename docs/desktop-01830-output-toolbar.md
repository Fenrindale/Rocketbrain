# Desktop 0.183.0 Database Output 결과 도구 막대

0.183.0은 Database Output 결과 위의 글자 단추 머리글 줄을 원본 DataGrip과 같은 한 줄 아이콘 도구 막대로 바꾸고, 결과 탭에 닫기 단추와 원본의 탭 메뉴를 더한다.

## 원본 기록

DataGrip 2026.3에서 SQLite `people` 표를 콘솔로 SELECT한 결과(Database Output)를 UI 트리와 화면으로 기록했다.

- 도구 막대 왼쪽: Switch to Table, Switch to Chart | Reload Page, Table Result Auto Refresh, Cancel Running Statements | Add Row, Delete Row, Revert Selected, Preview Pending Changes, Submit | Tx: Auto | DDL | Pin Tab, Find on Current Page, Table Result Local Filter, Record View, Table Coloring Options, Show Geo Viewer.
- 도구 막대 오른쪽: SQL, Open in Editor Tab | CSV ▾ | Export Data…, Copy to Database…, Compare Data | Manage Columns…, View as, Show Options Menu.
- View as: Transpose | Table(✓), Tree, Text.
- Show Options Menu: Show Value Editor(Shift+Enter), Show Aggregate View | Paste Format › | Reset View(비활성) | View Query, Copy Query to Console, Copy Query to Clipboard, Open Data Views Settings….
- Table Result Auto Refresh: ✓Disabled, 5 s, 10 s, 30 s, 1 m, 5 m | Custom….
- Table Coloring Options: Table Color Mapping(✓Off, Sequential, Diverging) | Options(Each Column Independently, Whole Table. Off일 때 비활성이고 체크가 없다) | Color Boolean Columns(비활성).
- 결과 탭 오른쪽 클릭: Rename Tab | Close Tab(Ctrl+Shift+F4), Close All Tabs, Close Other Tabs(탭이 하나면 비활성) | Pin Tab | Select Next Tab(Alt+Right), Select Previous Tab(Alt+Left), Show List of Tabs(Alt+Down). 탭 이름 옆에 ×가 있다.
- 도구 막대 단추는 Tab 키 순서에 들지 않는다.

## 바꾼 것

| 항목 | 0.182.0 | 0.183.0 |
| --- | --- | --- |
| 머리글 줄 | QUERY RESULTS, 원본 이름, View 선택 상자, Copy TSV, Export Data…, SQL, Open in Editor Tab, Pin Result, Rename Result, Close Result 글자 단추 | 원본 순서의 한 줄 아이콘 도구 막대. 글자 머리글 줄은 보이지 않는다 |
| 보기 바꾸기 | View 선택 상자 | Switch to Table, Switch to Chart, Record View, Show Geo Viewer, Compare Data 단추와 View as 팝업(Transpose, Table, Tree, Text) |
| 편집 단추 | 편집 줄의 Add Row, Revert Selected, Preview Pending Changes, Submit, Reload | 도구 막대의 Add Row, Delete Row, Revert Selected, Preview Pending Changes, Submit, Reload Page. 편집 줄에는 Enable Editing, Commit처럼 도구 막대에 없는 것만 남는다 |
| Tx | 편집 줄의 선택 상자 | 도구 막대 자리. 편집할 수 없는 결과에서는 비활성 `Tx: Auto` |
| 데이터 추출기 | 셀 메뉴의 Change Data Extractor | 도구 막대의 `CSV ▾` 단추도 같은 Data Extractors 팝업을 연다 |
| Table Coloring Options | 없음 | Sequential은 숫자 값이 클수록 진하게, Diverging은 범위 가운데보다 작으면 파랑, 크면 빨강으로 칠한다. 범위는 열마다 또는 표 전체 |
| Table Result Auto Refresh | 없음 | 고른 간격마다 Reload Page를 한다. 바뀐 내용이 있거나 셀을 편집하는 중이면 건너뛴다 |
| Show Options Menu | 없음 | 원본 행. View Query는 SQL 창을 열고, Open Data Views Settings…는 데이터 편집기 설정을 연다 |
| 결과 탭 | 이름만 | ×, 오른쪽 클릭 탭 메뉴, Ctrl+Shift+F4, Alt+Right, Alt+Left, Alt+Down. Close All Tabs와 Close Other Tabs는 고정한 탭을 남긴다 |
| Copy Cell, Copy Row, View Record, Edit Cell 줄 | 표 위에 보임 | 숨김. 셀 메뉴와 Record View 단추가 같은 일을 한다 |
| Focus Query Editor | 머리글 줄 글자 단추 | Output, Result 단추 줄 오른쪽의 Open Client in Editor 아이콘 |
| 좁은 패널 | 머리글 줄이 가로로 밀림 | 오른쪽 묶음은 남기고, 넘친 왼쪽 동작은 `»` 단추 메뉴로 보인다 |
| Tab 키 | 머리글 단추를 하나씩 지남 | 도구 막대 단추는 Tab 순서에서 빠지고, 결과 탭에서 Tab을 누르면 표로 간다 |

Preview Pending Changes 창은 편집 줄 아래에 열리고, 공간이 모자라면 편집 줄을 가리는 대신 높이를 줄인다.

## 남은 차이

- 원본은 결과 탭이 Database Output 제목 줄의 Output 옆에 있고 오른쪽에 콘솔 이름과 실행 시간 단추(`console 697 ms ▾`)가 있다. Rocketbrain은 Output, Result, Query Plan 단추 줄과 결과 탭 줄이 따로 있다.
- 원본의 떠 있는 `N rows ▾ | ⋮` 대신 아래쪽 페이지 줄과 Disable Paging 단추가 남아 있다.
- Reload Page와 Auto Refresh는 다시 읽을 수 있는 편집 결과에서만 켜진다. 원본은 읽기 전용 쿼리 결과도 다시 실행한다.
- 쿼리 결과에서 DDL은 비활성이다. 원본은 결과가 한 표에서 왔으면 켠다.
- Show Value Editor는 편집할 수 있는 셀에서만 켜지고, Show Aggregate View는 비활성이다. 쿼리 결과에는 옆 패널이 없다.
- Copy Query to Console, Paste Format, Reset View, Copy to Database…, Auto Refresh의 Custom…, Color Boolean Columns는 비활성이다.
- 쿼리 결과의 Record View는 옆 패널 대신 표를 레코드 보기로 바꾼다. 표 탭은 옆 패널을 연다.
- 아이콘 모양은 원본과 다르다.
- 표 편집기 탭의 도구 막대 순서는 이번에 바꾸지 않았다.

## 시험

- `test/results.test.js`: 도구 막대 순서와 비활성 상태, View as와 키보드 선택, Switch to Chart와 Switch to Table, Show Options Menu 행과 View Query, Open Data Views Settings…, Coloring 행과 Sequential 색, 팝업 바깥 클릭, 좁은 패널의 `»`와 그 메뉴의 Record View, 결과 탭 메뉴 행, Alt+Right, Alt+Left, Alt+Down, Ctrl+Shift+F4, × 닫기. 기존 시험은 View 선택 상자, Copy TSV, Copy Cell, Pin·Rename·Close Result 대신 도구 막대, 셀 메뉴, 탭 메뉴를 쓴다.
- `test/data-editor-viewer-settings.test.js`: Table Result Local Filter 단추 이름.

## 설치본 결과

설치본 0.183.0(확장 0.305.42)을 새 QA 상태(`s25-db`)에서 MySQL 8.4 QA 콘솔로 열고, 460px Database Output에서 실제 CDP 마우스와 키로 눌렀다.

| 확인 | 결과 |
| --- | --- |
| 도구 막대 | 머리글 글자 줄은 보이지 않고 한 줄 도구 막대가 뜬다. 460px에서는 Switch to Table과 `»` 다음에 SQL, Open in Editor Tab, CSV, Export Data…, Copy to Database…(비활성), Compare Data, Manage Columns…, View as, Show Options Menu가 보인다 |
| `»` | More actions 메뉴에 Switch to Chart부터 Show Geo Viewer까지 원본 순서로 나오고, 쓸 수 없는 것은 비활성이다. 여기서 Switch to Chart를 고르면 차트가 되고, Switch to Table로 돌아온다 |
| View as | Transpose, Table ✓, Tree, Text. Tree를 고르면 트리, 다시 Table을 고르면 표가 된다 |
| Show Options Menu | 원본 행 그대로. 읽기 전용 결과라 Show Value Editor는 비활성이다. View Query는 SQL 창을 열고 Escape로 닫으면 SQL 단추로 포커스가 간다 |
| Table Coloring Options | Off ✓에서 Sequential을 고르면 숫자 칸 8개가 칠해지고, 다시 열면 Sequential ✓, Each Column Independently ✓. Whole Table, Off도 바뀐다 |
| 결과 탭 메뉴 | Rename Tab, Close Tab, Close All Tabs, Close Other Tabs(탭 하나일 때 비활성), Pin Tab, Select Next/Previous Tab, Show List of Tabs. Pin Tab 뒤 탭 이름에 pinned가 붙는다 |
| 탭 두 개 | 표 칸에서 Alt+Left, Alt+Right로 탭이 바뀌고 포커스는 표 칸에 남는다. Alt+Down은 Tabs 목록(Result 2 ✓)을 연다. Close Other Tabs는 고정한 Result 1을 남긴다. Result 2의 ×를 마우스로 누르면 그 탭만 닫힌다 |
| CSV ▾, Export Data… | Data Extractors 팝업이 열리고 Escape로 닫히면 CSV 단추로 포커스가 간다. Export Data…는 원본 대화창을 열고 Escape로 닫힌다. 클립보드 동작은 누르지 않았다 |

설치본에서 찾은 차이는 0.184.0에서 고쳤다.

- Open Data Views Settings…가 설정 대화창을 Appearance 쪽으로 연다. 원본은 Data Views 쪽을 연다.
- `»`에서 고른 팝업 행을 실행한 뒤 포커스가 사라진다. 도구 막대를 다시 배치할 때 `»`를 잠깐 숨기기 때문이다.
- 좁은 패널에서 단추가 모두 `»`로 간 묶음이 빈 자리를 차지해, 왼쪽에 Switch to Table 하나만 남는다.
- 원본은 Output도 결과 탭과 같은 줄의 탭이라 결과 탭이 하나여도 Select Next Tab, Select Previous Tab, Show List of Tabs가 켜져 있다.
