# Desktop 0.178.0 결과 표 열 머리글 메뉴와 정렬 키

0.178.0은 DataGrip 결과 표의 열 머리글 오른쪽 클릭 메뉴를 원본과 같은 행, 같은 순서, 같은 조건으로 맞춘다. 쿼리 결과도 원본처럼 표 안에서 정렬하고, 원본의 정렬·열 선택 키를 잇는다. 0.177.0 설치본에서 찾은 창 결함도 고친다.

## 원본 기록

2026-12-11에 격리 프로필의 DataGrip 2026.3에서 일회용 SQLite 표본(표 people: id, name, city, score, 3행)을 열고, 콘솔 쿼리 결과와 F4 표 편집기 두 곳에서 열 머리글을 오른쪽 클릭해 읽었다. 화면 사본은 공개하지 않는다.

기본 상태의 메뉴(쿼리 결과와 표 편집기가 같다):

| 순서 | 행 | 키 표시 | 상태 |
| --- | --- | --- | --- |
| 1 | Copy Column Name | | |
| 2 | Select Column | Ctrl+W | |
| | 구분선 | | |
| 3 | Pin Column | | 고정한 열이면 Unpin Column |
| 4 | Pin Columns Up to Here | | 고정한 열이면 없음 |
| 5 | Unpin All Columns | | 고정한 열이 있을 때만 |
| | 구분선 | | |
| 6 | Hide Column | | |
| 7 | Hide Other Columns | | |
| 8 | Show All Columns | | 숨긴 열이 있을 때만 |
| 9 | Manage Columns… | Ctrl+F12 | |
| | 구분선 | | |
| 10 | Fit Columns to Window | | |
| 11 | Reset Columns Width | Ctrl+Alt+Shift+Up | |
| | ORDER BY 제목 | | |
| 12 | Ascending | Alt+Shift+Up | 이미 오름차순이면 비활성 |
| 13 | Descending | Alt+Shift+Down | 이미 내림차순이면 비활성 |
| | Add to ORDER BY 제목 | | |
| 14 | Ascending | Alt+Click | 다른 열이 정렬돼 있고 이 열은 아닐 때만 활성. 이 열이 정렬돼 있으면 키 표시가 없다 |
| 15 | Descending | Alt+Double Click | 같음 |
| | 구분선 | | |
| 16 | Set Local Filter | | "Local Filter For '<열>'" 팝업 |
| | 구분선 | | |
| 17 | Clear Sorting | Ctrl+Alt+Shift+Backspace | 이 열이 정렬돼 있을 때만 활성 |
| | 구분선 | | |
| 18 | Set Highlighting Language… | | 언어 목록 팝업 |
| 19 | Change Display Type ▸ | | 숫자 열(id, score)에서만 |

원본 동작:

- Alt+Shift+Up을 누르면 그 열이 오름차순이 되고 머리글에 화살표가 생긴다. 쿼리를 다시 실행하지 않고 표 안에서 행 순서가 바뀐다.
- 두 열을 정렬하면 머리글에 정렬 순서 1, 2가 붙는다.
- Clear Sorting과 Ctrl+Alt+Shift+Backspace는 그 열(선택한 열)의 정렬만 지우고 다른 열의 정렬은 남긴다.
- Ctrl+Alt+Shift+D(Clone Column)와 Alt+Shift+Delete(Delete Selected Columns)는 쿼리 결과와 표 편집기 모두에서 아무 일도 하지 않았다. 원본의 등록 정보로는 두 동작과 Add Column이 열 머리글 메뉴에 있지만, 데이터베이스 결과에서는 메뉴에 보이지 않는다.

## 바뀐 점

| 대상 | 0.177.0 | 0.178.0 |
| --- | --- | --- |
| 열 머리글 메뉴 | Manage Columns, Pin Column, Unpin Column, Pin Columns Up to Here, Unpin All Columns, Fit Columns to Window, Reset Columns Width 일곱 행이 늘 보임 | 위 표의 1–18행을 원본 순서와 조건으로 보인다. 위아래·Home·End는 활성 행만 옮겨 다닌다 |
| Copy Column Name, Hide Column, Hide Other Columns, Show All Columns, Set Local Filter | 메뉴에 없음 | 원본처럼 동작한다 |
| 쿼리 결과 정렬 | 표(F4)만 정렬할 수 있었다 | 쿼리 결과도 머리글의 정렬 표시와 메뉴로 표 안에서 정렬한다 |
| Alt+Shift+Up / Alt+Shift+Down | 결과 표에서 반응 없음 | 선택한 셀의 열을 오름차순·내림차순으로 정렬한다 |
| Ctrl+Alt+Shift+Backspace | 반응 없음 | 선택한 열의 정렬을 지운다 |
| Select Column, Ctrl+W, Ctrl+Space | 없음 | 그 열의 불러온 셀을 모두 고른다. Ctrl+C는 그 열의 값을 한 줄에 하나씩 복사한다. 다른 셀을 누르거나 방향키로 움직이면 풀린다 |
| 정렬한 뒤 셀 복사와 셀 값 필터 | 화면 순서의 행 번호로 결과를 읽어 다른 행 값을 쓸 수 있었다 | 화면에 보이는 그 행의 값을 쓴다 |
| 입력 칸이 둘 이상인 창(Copy Class, Copy 등)의 Enter | OK가 눌리지 않음 | 원본처럼 OK를 누른다 |
| 메뉴로 연 창을 닫은 뒤 포커스 | 어디에도 돌아가지 않음 | 편집기로 돌아간다 |

## 남은 차이

- Set Highlighting Language…는 Rocketbrain 값 편집기에 언어별 강조가 없어 비활성이다.
- 숫자 열의 Change Display Type 하위 메뉴가 없다.
- 행 앞의 아이콘(Pin, Manage Columns)이 없다.
- 셀 여러 개를 Shift+클릭으로 고른 뒤 Ctrl+C는 여전히 현재 셀 하나만 복사한다. 열 전체 선택만 열 값을 복사한다.
- CSV 편집기가 없어서 Add Column, Clone Column, Delete Selected Columns가 보이는 곳이 없다. 데이터베이스 결과에서는 원본과 같이 아무 일도 하지 않는다.

## 설치본 결과

2026-12-11에 CI 빌드(실행 48643614649, 커밋 e66931f0)로 만든 0.178.0 설치 파일을 격리 폴더에 설치하고(제품 0.178.0, 확장 0.305.37), 새 프로필 두 개(DataGrip 표본, Java 표본)를 숨은 창에서 CDP 마우스·키 입력으로 확인했다. 결과 표는 일회용 MySQL 8.4 표본에 `SELECT p.id, p.name, q.id AS id2, q.name FROM qa_people p JOIN qa_people q`(이름이 같은 열 둘, 4행)를 실행해 Database Output에 띄웠고, 표 편집기는 Database Explorer에서 qa_people을 F4로 열었다.

| 확인 | 결과 |
| --- | --- |
| 쿼리 결과 name 머리글 오른쪽 클릭 | 원본 기록의 1–18행이 같은 순서, 같은 활성 상태로 보였다. 처음 포커스는 Copy Column Name |
| ORDER BY Ascending | name만 오름차순(1). 이름이 같은 두 번째 name 열에는 표시가 붙지 않았다 |
| 다른 열에서 Add to ORDER BY Descending | id2가 내림차순(2)으로 더해지고 행이 두 기준으로 다시 놓였다 |
| id2 칸에서 Alt+Shift+Down | id2만 내림차순(1)으로 바뀌었다 |
| Ctrl+Alt+Shift+Backspace | 그 열의 정렬이 지워졌다 |
| 두 번째 name 칸에서 Alt+Shift+Up 뒤 그 머리글 메뉴 | ORDER BY Ascending 비활성, Add to ORDER BY 두 행 비활성에 키 표시 없음, Clear Sorting 활성 |
| 그 메뉴에서 End, Enter | Clear Sorting이 눌려 정렬이 지워졌다 |
| name 칸에서 Ctrl+W | name 열 4칸이 선택됐다. 다른 칸을 누르자 풀렸다 |
| Hide Column, 다른 머리글 메뉴 | 열이 숨고 메뉴에 Show All Columns가 생겼다. Show All Columns로 다시 보였다 |
| Pin Column, 같은 머리글 메뉴 | Unpin Column, Unpin All Columns로 바뀌었다. Unpin All Columns로 풀렸다 |
| Set Local Filter | "Local Filter For 'name'" 팝업(검색, Value/Count, "Select a checkbox to filter rows")이 열렸다 |
| F4 표 편집기 name 머리글 메뉴 | 쿼리 결과와 같은 행과 상태 |
| 표 편집기 name 칸에서 Alt+Shift+Down | ORDER BY 칸이 `name DESC`가 되고 서버에서 다시 읽어 행이 뒤집혔다 |
| Copy Class 입력 칸에서 Enter | OK가 눌려 AppEnter178.java가 만들어지고 새 탭이 편집기 포커스로 열렸다(확인 뒤 지움) |
| Refactor > Copy Class…를 Cancel, Escape로 닫기 | 두 번 모두 편집기로 포커스가 돌아갔다 |
| DataGrip File > Save As… Copy 창 Cancel | 편집기로 포커스가 돌아갔다 |

Copy Column Name은 사용자 클립보드를 바꾸므로 설치본에서 누르지 않았다(브라우저 테스트가 가짜 클립보드로 확인한다).

설치본에서 찾은 결함(0.179.0에서 고친다):

- Database Output이나 표 편집기 탭의 높이가 메뉴보다 낮으면 메뉴 아래쪽(Add to ORDER BY 아래)이 잘려 마우스로 누를 수 없다. 웹뷰 밖으로는 그릴 수 없으므로 메뉴를 창 높이에 맞추고 스크롤해야 한다.
- 메뉴 행을 누른 뒤 포커스가 표로 돌아가지 않는다. 원본은 표에 남는다.
- 표 편집기에서 ORDER BY로 다시 읽은 뒤 포커스가 표에서 빠진다.
- Database Output을 최대화해 편집기가 가려진 상태에서 Save As… Copy 창을 닫으면 포커스가 어디에도 가지 않는다.
