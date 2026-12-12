# Desktop 0.236.0 Settings > Quick Lists 원본 배치, 0.235.0 설치본 문제 수정

0.236.0에서는 Appearance & Behavior > Quick Lists 페이지와 Add Actions to Quick List 창을 DataGrip 원본의 배치로 바꿨다. 0.235.0 설치본에서 찾은 Menus and Toolbars 작은 창 위치와 Query Execution 체크 상자 너비도 고쳤다.

## 원본 기록

- `orig-dg/settings-quick-lists-0235.png`: 빈 페이지. 왼쪽 목록 위에 +, − 도구 단추가 있고 목록 가운데에 "No quick lists"가 보인다. 오른쪽에는 Quick Lists가 무엇인지 설명하는 글만 있다. 안내 글 줄은 없다.
- `orig-dg/settings-quick-lists-add-0235.png`: 목록에 포커스를 두고 Alt+Insert로 추가한 화면. 이름이 빈 줄이 골라져 있고 오른쪽에 Display name:, Description: 칸과 동작 목록이 있다. 동작 목록 위에는 +, 구분선(---), −, 위로, 아래로 단추가 있고 빈 목록에는 "No actions"가 보인다. 경로 옆에 Revert changes 링크가 생긴다.
- `orig-dg/settings-quick-lists-add-actions-0235.png`: 동작 + 단추가 여는 Add Actions to Quick List 창(440x640). 위에 모두 펴기, 모두 접기, 검색 칸, 단축키로 찾기 단추가 있고 그 아래 Keymap과 같은 범주 트리(Editor Actions, Main Menu, Tool Windows …)가 있다. 아래에 OK, Cancel이 있다.
- 원본 설정 창에서는 Apply와 OK를 누르지 않아, 이름 없이 Apply했을 때의 동작은 기록하지 않았다.

## 0.235.0까지

목록과 동작 목록 아래에 Add Quick List, Remove Quick List, Add Actions…, Add Separator, Remove Action, Move Up, Move Down 글 단추가 있었다. 페이지 위와 설정 트리 설명에 원본에 없는 안내 글이 있었다. 새 목록은 "New Quick List 1" 같은 이름으로 생겼다. Add Actions 창은 동작 이름을 평평하게 80개까지 보이고 눌러서 고르는 목록이었고 단추는 Cancel, Add 순서였다.

## 바꾼 것

- 안내 글이 없다. 목록이 비었을 때 왼쪽에 "No quick lists", 오른쪽에 Quick Lists 설명 글이 보인다.
- 목록 위에 Add(+)와 Remove(−) 그림 단추가 있다. Alt+Insert와 Alt+Delete도 그대로 된다.
- 새 목록은 이름이 비어 있고 Display name 칸에 포커스가 간다. 이름이 없으면 Apply할 때 이전처럼 이름이 필요하다는 알림이 나오고 저장하지 않는다.
- 오른쪽은 Display name:, Description: 다음에 동작 목록이다. 동작 목록 위에 Add(+), Add Separator, Remove(−), Move Up, Move Down 그림 단추가 있고 빈 목록에는 "No actions"가 보인다.
- Add Actions to Quick List 창은 위에 Expand All, Collapse All, 검색 칸, Find Actions by Shortcut 단추가 있고 그 아래 Keymap 범주 트리가 있다. 범주는 처음에 접혀 있고 누르면 펴진다. 검색하면 맞는 동작이 있는 범주만 펴서 보인다. 동작을 누르면 그 동작 하나가 골라지고 Ctrl을 누른 채 누르면 더 고른다. OK는 고른 동작을 선택한 동작 다음에 넣는다. 단추 순서는 OK, Cancel이다.
- 트리는 위아래 화살표로 줄을 고르고, 오른쪽 화살표로 범주를 펴거나 첫 동작으로 가고, 왼쪽 화살표로 범주로 돌아가거나 접는다. 동작이 골라져 있으면 Enter가 OK다.
- Find Actions by Shortcut은 Rocketbrain에 단축키로 동작을 찾는 기능이 아직 없어 비활성이다.
- Menus and Toolbars의 Add…, Edit Icon…, Restore Actions…가 여는 작은 창이 트리 아래가 아니라 도구 단추 바로 아래, 트리 위에 겹쳐 열린다. 0.235.0에서는 500px 트리 아래에 붙어 페이지를 내려야 보였다.
- Query Execution의 선택 상자 213px 너비 규칙이 Open results in new tab 체크 상자에는 걸리지 않는다. 0.235.0에서는 체크 상자가 넓은 흰 상자로 보였다.

## 시험

- `test/desktop-workbench-quick-lists.test.js`(새 파일, `test/desktop-workbench.test.js`가 1 MiB를 넘지 않도록 Quick Lists 시험 두 개를 옮김): 빈 페이지의 도구 단추, "No quick lists", 설명 글, 안내 글 없음을 본다. Add 뒤에 이름 빈 줄이 골라지고 Display name에 포커스가 가며 동작 목록 도구 단추 순서와 "No actions"를 본다. 이름 없이 Apply하면 쓰지 않는다. Add Actions 창의 도구줄 순서, 비활성 단축키 찾기, 범주 순서, 접힌 시작, Expand All과 Collapse All, 키보드 이동, 검색과 고르기, OK를 본다. 기존 저장, 취소, 삭제, Keymap 연결 시험은 그대로 통과한다.
- `test/desktop-workbench.test.js`: Menus and Toolbars에서 Add…를 누르면 작은 창이 트리보다 앞에 놓인다.

## 남은 차이

- 경로 옆 Revert changes 링크는 아직 없다(모든 설정 페이지 공통).
- 범주 트리의 하위 묶음(Editor Actions 아래 묶음 등)은 원본처럼 나누지 않았다. 범주 아래에 동작이 바로 있다.

## 설치본 결과

GitHub Actions 빌드 48963958554(커밋 ccf33dd1)의 설치본 0.236.0(확장 0.305.95)을 새 프로필로 열어 Database 모드에서 확인했다. 설치 파일 SHA-256은 400d522385958c6458dc21eeb2e6187d1addb00a4444d9b25fa0f25c5c808696이다.

- Quick Lists 빈 페이지는 목록 위 +, −(비활성), 목록 가운데 "No quick lists", 오른쪽 설명 글이고 안내 글이 없다.
- +를 누르자 이름 빈 줄이 골라지고 Display name 칸에 포커스가 갔다. 오른쪽에 Display name:, Description:, 위에 +, 구분선, −, 위, 아래 단추가 있는 동작 목록과 "No actions"가 보였다.
- 이름을 "QA Tools"로 쓰고 동작 +를 누르면 440px 너비의 Add Actions to Quick List 창이 열렸다. 위에 Expand All, Collapse All, 검색 칸(포커스), Find Actions by Shortcut(비활성), 그 아래 Editor Actions부터 Other까지 범주 트리, 아래에 OK, Cancel이 있다. "Search Everywhere"를 검색해 동작을 누르고 Enter를 누르자 창이 닫히고 동작 목록에 들어갔다. Apply 뒤 사용자 설정 파일의 `rocketbrain.workbench.quickLists`에 이름 "QA Tools"와 `rocketbrain.searchEverywhere`가 저장됐다.
- Menus and Toolbars에서 Main Toolbar > Right를 고르고 Add…를 누르자 작은 창이 도구 단추 바로 아래, 트리 위(y 193px)에 열렸다.
- Query Execution의 Open results in new tab 체크 상자는 16px 크기로 이름 바로 앞에 보였다.

설치본에서 찾은 문제(다음 판에서 고침):

- Display name에 글을 쓴 직후 동작 +를 처음 누르면 아무 일도 없고 두 번째에 열렸다. 이름 칸이 포커스를 잃을 때 페이지를 다시 그려 첫 클릭이 사라진다.
- Add Actions to Quick List 창 안쪽 여백이 없어 제목과 도구줄이 창 가장자리에 붙는다.
