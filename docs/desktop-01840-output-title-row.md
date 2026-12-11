# Desktop 0.184.0 Database Output 제목 줄

0.184.0은 Database Output의 결과 탭을 원본 DataGrip처럼 Output 옆 제목 줄로 옮기고, 세션 선택 상자를 원본의 출력 클라이언트 단추와 목록으로 바꾼다.

## 원본 기록

DataGrip 2026.3에서 SQLite 콘솔의 `select * from people` 결과를 띄운 상태를 UI 트리와 화면으로 기록했다.

- 제목 줄 왼쪽: Database Output | Output | 결과 탭(`main.people`, 표 아이콘, ×). Explain Plan을 하면 계획도 같은 줄의 탭으로 생긴다.
- 제목 줄 오른쪽: 출력 클라이언트 단추(`console 697 ms ▾`, 접근성 이름은 클라이언트 이름), Open Client in Editor, Options(⋮), Hide(—).
- 출력 클라이언트 단추를 누르면 데이터 소스 아래에 그 소스의 클라이언트(표 편집기 `people`, `console`)가 나무 모양으로 나오고, 지금 클라이언트가 선택돼 있다. 맨 아래 줄은 `Manage sessions…`이다. Active editor나 All clients 같은 항목은 없다.
- 결과 탭과 Output은 같은 줄의 탭이라, 결과 탭을 누르면 Output 대신 그 결과가 보인다.

## 바꾼 것

| 항목 | 0.183.0 | 0.184.0 |
| --- | --- | --- |
| 결과 탭 | Output, Result, Query Plan 단추 줄 아래 따로 한 줄 | Output 바로 오른쪽, 같은 줄. Output을 보는 동안에도 남는다 |
| Result 단추 | 있음 | 없음. 결과 탭을 누르면 결과가 보인다 |
| Query Plan | 계획이 없으면 비활성 단추 | 계획이 있을 때만 결과 탭 뒤에 보인다 |
| 세션 선택 | `Session client` 이름표와 선택 상자(Active editor, All clients, 소스별 클라이언트, Manage Sessions…) | 오른쪽 끝 `클라이언트 이름 N ms ▾` 단추. 누르면 소스 이름 아래 클라이언트 목록과 `Manage sessions…`. 지금 클라이언트에 ✓ |
| 클라이언트를 고른 뒤 | 바뀐 편집기를 따라가거나 All clients로 모두 보기 | 다른 편집기로 옮기면 그 편집기의 클라이언트를 따라간다. 다른 콘솔의 실행이 끝났을 때 바꿀지는 기존 설정을 따른다. 모두 보기는 원본에 없어 뺐다 |
| Tab 키 | 클라이언트 선택 상자와 Open Client in Editor를 지남 | 제목 줄 오른쪽 단추는 IntelliJ 도구 창 머리글처럼 Tab 순서에서 빠지고, 결과 탭에서 Tab을 누르면 결과로 간다 |

0.183.0 설치본에서 찾은 차이도 고쳤다.

| 항목 | 0.183.0 | 0.184.0 |
| --- | --- | --- |
| Open Data Views Settings… | 설정 대화창이 Appearance 쪽으로 열림 | Database › Data Editor and Viewer 쪽으로 열림 |
| `»`에서 고른 팝업 행 | 실행 뒤 포커스가 사라짐 | 도구 막대를 다시 배치해도 `»`가 포커스를 지킨다 |
| 좁은 패널 | 단추가 모두 `»`로 간 묶음이 빈 자리를 차지 | 그런 묶음은 구분선까지 자리를 차지하지 않아 왼쪽 단추가 더 남는다 |
| Select Next Tab, Select Previous Tab, Show List of Tabs | 결과 탭이 하나면 비활성, 결과 탭끼리만 오감 | 원본처럼 Output과 Query Plan도 탭으로 친다. 결과 탭이 하나여도 켜지고, Alt+Left/Right는 Output을 거치며, Show List of Tabs 맨 위가 Output이다. Output은 Ctrl+Shift+F4로 닫히지 않는다 |

## 남은 차이

- 원본의 `Database Output` 글자와 Options(⋮), Hide(—)는 Code OSS 패널 제목 줄에 있다. Options 메뉴의 Close All, Group Tabs는 아직 없다.
- 원본 목록은 나무 모양이라 소스를 접을 수 있다. Rocketbrain은 소스 이름을 머리글로 둔 메뉴다.
- 떠 있는 `N rows ▾ | ⋮` 대신 아래쪽 페이지 줄이 남아 있다.
- 결과 탭과 Output 탭에 원본 아이콘이 없다.

## 시험

- `test/results.test.js`: Open Data Views Settings…가 Data Editor and Viewer 페이지로 설정 대화창을 여는 것, Tabs 목록 맨 위의 Output, Output에서 Alt+Right로 첫 결과 탭, 거기서 Alt+Left로 Output. 클라이언트 단추 글자(이름과 ms), 목록의 소스 머리글이 HTML로 해석되지 않는 것, ✓, `Manage sessions…`, Escape. Output을 보는 동안 결과 탭이 Output 줄에 남고, 결과 탭을 누르면 결과로 돌아가는 것. 클라이언트를 골라 출력 줄을 거르는 것. 결과 탭에서 Tab을 누르면 결과로 가는 것.
- `test/database-output-selected-file.test.js`: 목록에서 고른 콘솔이 뒤에서 끝난 다른 콘솔 실행에 그대로 남고, 설정을 끄면 끝난 콘솔로 바뀌는 것.

## 설치본 결과

설치본 0.184.0(확장 0.305.43)을 새 QA 상태(`s26-db`)에서 MySQL 8.4 QA 콘솔로 열고, 460px Database Output에서 실제 CDP 마우스와 키로 눌렀다.

| 확인 | 결과 |
| --- | --- |
| 제목 줄 | 한 줄(32px)에 Output, `Result 1 ×`, Open Client in Editor, `console.sql 1 ms ▾`가 있다. Result 단추와 Session client 선택 상자는 없다 |
| Output과 결과 탭 | Output을 누르면 실행 기록이 보이고 결과 탭은 같은 줄에 남는다. 결과 탭을 누르면 결과로 돌아간다 |
| 클라이언트 단추 | 목록에 `MySQL 8.4 QA` 머리글, `console.sql ✓`, 구분선, `Manage sessions…`. Escape로 닫힌다. Manage sessions…는 Console Sessions 목록을 연다 |
| Alt 키 | 표 칸에서 Alt+Left로 Output, Alt+Right로 Result 1. Alt+Down은 Tabs 목록(Output, Result 1 ✓) |
| 탭 메뉴 | 결과 탭이 하나여도 Select Next Tab, Select Previous Tab, Show List of Tabs가 켜져 있다. Close Other Tabs만 비활성 |
| 좁은 도구 막대 | 왼쪽에 Switch to Table, Switch to Chart, `»`가 남는다. `»`에서 Record View를 두 번 골라 레코드 보기와 표를 오가도 포커스는 `»`에 남는다 |
| Open Data Views Settings… | 설정 대화창이 Database › Data Editor and Viewer 페이지로 열린다 |

Open Client in Editor가 클라이언트 단추 앞에 있었다. 원본은 클라이언트 단추 뒤에 있어 0.185.0에서 고쳤다.
