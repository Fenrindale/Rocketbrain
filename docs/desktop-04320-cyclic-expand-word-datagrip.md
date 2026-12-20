# Desktop 0.432.0: DataGrip 모드의 Cyclic Expand Word

DataGrip 모드의 편집기에서도 Alt+/가 캐럿 앞 글자로 시작하는 낱말을 같은 파일과 열린 다른 편집기에서 찾아 차례로 채운다. Alt+Shift+/는 반대 차례다. 전에는 IntelliJ IDEA 모드에서만 이 키가 동작했다.

## 원본에서 본 것

- DataGrip 2026.3 키맵 기록에 HippieCompletion(Cyclic Expand Word, Alt+/)과 HippieBackwardCompletion(Cyclic Expand Word (Backward), Alt+Shift+/)이 등록되어 있다.
- 2026-12-20 격리 프로젝트 grid-observe의 console_17 [second.sqlite] 끝에 "la"를 치고 Alt+/를 누르자 같은 콘솔의 낱말 "label"로 바뀌었다. 글자를 지워 콘솔을 원래대로 돌렸다. 문장은 실행하지 않았다.

## 바뀐 것

- desktop/keyboard-defaults.cjs: Alt+/와 Alt+Shift+/가 IntelliJ IDEA 모드와 DataGrip 모드의 쓰기 가능한 편집기에서 Cyclic Expand Word와 그 반대 차례를 부른다. 명령은 IntelliJ IDEA 모드에서 쓰던 것 그대로다.

## 원본과 다른 점과 내가 정한 것

- 원본 DataGrip에서는 Alt+/만 눌러 보았다. Alt+Shift+/는 같은 동작의 반대 차례라 함께 켰다.
- 키맵 기록에서 DataGrip 모드에 아직 없는 Alt+Q(Context Info)와 Ctrl+Alt+.(Custom Folding…)는 SQL 편집기에서의 원본 동작을 보지 못해 켜지 않았다. Alt+Q는 캐럿이 하위 쿼리 안에 있어도 짧은 파일에서는 아무것도 보이지 않았다.

## 시험

- test/datagrip-expand-word-key.test.js: 두 키가 두 모드의 쓰기 가능한 편집기에서 그 명령에 닿는 것.
- test/desktop-menu-commands.test.js(전과 같음): 낱말을 찾는 차례와 되돌아오는 것.

## 0.431.0 설치본에서 고친 것

0.431.0 설치본에서 내 QA 파일 qa-0403/dg/reports/spare.sqlite에 표 넷(shelf, crate, stamp, crate_stamp)과 외래 키 셋(두 열짜리 하나 포함)을 만들고, main의 Diagrams ▸ Show Diagram…으로 다이어그램을 열었다. 탭 이름은 "main"이었고, 아이콘 단추 줄, 격자 캔버스, 키 열이 선 아래에 오는 표 상자, "sa, sb:a, b" 글자가 보였다. 고칠 것이 하나 있었다.

- crate, crate_stamp, shelf가 한 줄에 놓였는데, crate에서 shelf로 가는 선이 가운데 crate_stamp 상자 밑으로 지나가 상자에 가려졌다. 그 선이 crate와 crate_stamp 사이의 짧은 구간을 crate_stamp에서 crate로 가는 선과 함께 써서, 그 선의 글자 "crate_id:id"가 상자에 덮여 "r crat"처럼 잘렸다.
- 이제 선의 자리는 src/db/schema-erd.js의 edgeRoute가 정한다. 곧게 그린 선이 다른 상자를 지나면, 길을 막는 상자들 아래 12만큼 떨어진 곳으로 돌아간다(위아래로 놓인 표 사이라면 오른쪽으로). 거기도 막히면 위(또는 왼쪽)로 돈다. 12는 두 줄 사이의 가운데로 지나는 다른 선과 겹치지 않게 내가 정한 값이다. 처음에 24로 그려 보니 crate_stamp에서 stamp로 가는 선과 거의 겹쳤다.
- 같은 높이에 나란히 놓인 두 표 사이의 선은 글자를 선 위 가운데에 둔다. 글자는 상자를 다 그린 뒤에 그려서 상자에 덮이지 않는다.
- 남은 것: 돌아가는 선의 글자를 다른 선이 지나갈 수 있다. 원본은 선 배치를 자기 방식으로 하고, 처음 자리도 원본과 다르다.
- test/schema-erd-ui.test.js: 설치본의 세 표 자리에서 crate→shelf 선이 가운데 상자를 지나지 않고 아래로 돌며, 글자가 어느 상자 안에도 없다. 가운데 상자를 빼고 그리면 그 선이 상자를 지난다(전의 모습). 위아래로 놓인 표 사이에 상자가 있으면 오른쪽으로 돈다. 길에 없는 상자는 선을 바꾸지 않는다.

## 설치본 결과

Windows 설치본 0.432.0(커밋 8b893c4d)을 프로필 s160으로 띄워 DataGrip 모드에서 Alt+/와 Alt+Shift+/, 0.431.0에서 고친 다이어그램 선을 확인했다.

- DataGrip 모드(qa-0403/dg): cte.sql 끝에 새 줄을 넣고 "tw"를 친 뒤 Alt+/를 누르자 같은 파일의 낱말 "two"로 바뀌었다. 한 번 더 누르자 다른 후보가 없어 "tw"로 돌아왔다. Alt+Shift+/도 "tw"를 "two"로 바꾸었다. Ctrl+Z로 친 것을 모두 되돌려 파일이 바뀌지 않은 상태로 돌아갔다. 문장은 실행하지 않았다.
- 0.431.0에서 고친 다이어그램 선: spare.sqlite ▸ main의 다이어그램에서 crate→shelf 선이 가운데 crate_stamp 상자 밑으로 지나지 않고 그 줄의 상자들 아래로 돌아 shelf 아래에 화살촉이 닿았다. "crate_id:id", "shelf_id:id", "sa, sb:a, b"가 모두 보였다. crate_stamp에서 stamp로 내려가는 선이 "shelf_id:id" 글자를 가로지르는 것은 남아 있다.
- 주 메뉴 세기는 IntelliJ IDEA 424/102, DataGrip 255/64다(합계 675). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 36개, DataGrip 27개다.
- 주 메뉴의 켜진 행은 Java 424개(꺼짐 102), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
