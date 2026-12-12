# Desktop 0.222.0 Problems 단추 줄과 Speed Search, Terminal에서 IDE 단축키

0.222.0에서는 IntelliJ IDEA 모드 Problems 도구 창의 트리 왼쪽에 원본의 세로 단추 줄(View Options, Show Quick-Fixes, Open Editor Preview)을 붙이고, Problems 트리에 Speed Search를 넣었다. 그리고 Terminal에 초점이 있을 때 원본이 IDE에 넘기는 단축키를 Rocketbrain도 IDE 명령으로 보낸다.

## 원본 기록

2026-12-12 IntelliJ IDEA 2026.3에서 Problems를 열어 숨은 데스크톱에서 관찰했다(`orig-idea/tree-problems-0221.json`, `orig-idea/problems-options-0221.png`, `orig-idea/problems-preview-0221.png`, `orig-idea/problems-header-options-0221.png`).

- 단추 줄(49,674 38×277): 이름 없는 보기 단추(56,679 24×26), Show Quick-Fixes(56,705), Open Editor Preview(56,731). 트리는 88부터.
- 보기 단추 목록(170×268): `Show` 제목, ✓Warning, ✓Debugger Suggestion, ✓Weak Warning, ✓Server Problem, ✓Show Other Problems, 구분선, `Sort By` 제목, ✓Severity, Name, 구분선, Group by Inspection. 원본 단추에는 이름과 풍선 도움말이 없어 관찰 도구로 누를 수 없었다. 목록은 동작 이름(ProblemsView.Frontend.Options)으로 열어 기록했고, 단추를 눌렀을 때 목록이 뜨는 자리는 기록하지 못했다.
- Open Editor Preview: 누르면 Problems 내용이 반으로 갈려 왼쪽에 트리(49..700), 오른쪽에 고른 문제의 파일 편집기가 나온다. 다시 누르면 돌아온다.
- 머리글 Options 목록: Open Files with Single Click, Enable Preview Tab, Open Editor Preview, 구분선, Speed Search(Ctrl+F or any symbol), 구분선, Group Tabs, View Mode >, Move to >, Resize >, 구분선, Remove from Sidebar. 0.221.0까지 기록과 같다.

- Speed Search(`orig-idea/problems-speed-0221.png`, `orig-idea/problems-speed-down-0221.png`): 트리에서 `va`를 치면 트리 왼쪽 위(88,644 88×30, 트리 위 30 px)에 돋보기와 `va`가 든 상자가 뜬다. 초점은 트리에 남는다. 선택이 지금 줄 다음의 첫 일치 줄(Value of parameter …)로 가고, 일치한 글자가 App.java와 그 줄에 표시된다. Down은 다음 일치 줄로 가며 끝에서 처음(App.java)으로 돈다. Escape는 상자를 닫고 선택은 둔다.

관찰 뒤 Open Editor Preview를 다시 꺼서 되돌리고, Problems는 Shift+Escape로 숨긴 뒤 Project에 초점을 되돌렸다.

### Terminal에서 단축키

같은 날 두 원본에서 Terminal(PowerShell)에 초점을 두고 키를 하나씩 보내 IDE가 받는지 셸이 받는지 봤다. Terminal이 이미 활성일 때 Terminal 열기 동작을 다시 하면 Terminal이 숨어 키가 편집기로 가므로, 그렇게 된 키는 Terminal에 초점이 있는지 확인하고 다시 봤다.

| 키 | IntelliJ IDEA | DataGrip |
| --- | --- | --- |
| Alt+0, Alt+3, Alt+4, Alt+5, Alt+6, Alt+7, Alt+9 | IDE(해당 도구 창이 열리고 초점이 간다) | IDE |
| Alt+1 | IDE(Project) | 셸 |
| Alt+8 | IDE(Services) | 셸 |
| Alt+2 | 셸 | 셸 |
| Alt+F12 | IDE(Terminal이 숨는다) | IDE |
| Shift+Escape | IDE(Terminal이 숨는다) | IDE |
| Ctrl+Shift+A, Ctrl+Shift+N, Ctrl+Shift+F, Ctrl+Alt+S, Ctrl+Tab | IDE | IDE |
| Ctrl+N | IDE(Go to Class) | 셸 |
| Ctrl+Shift+F12 | IDE(모든 도구 창이 숨는다) | 보지 않았다 |
| Escape, Ctrl+E, Ctrl+Shift+E | 셸 | 셸 |

관찰 뒤 두 원본의 도구 창 배치를 처음처럼 되돌렸다. IntelliJ IDEA 왼쪽 막대에는 이번에 처음 연 Commit, Run, Debug, Find 단추가 남았다.

## 0.221.0까지

0.221.0 설치본에서 Problems 트리에 글자를 치거나 Ctrl+F를 눌러도 아무것도 열리지 않았다. Terminal에서 Alt+6을 누르면 PowerShell이 그 키를 받았다(`digit-argument: 6`). Rocketbrain의 IDE 단축키는 Terminal 초점에서 켜지지 않게 되어 있었다.


Problems 트리가 내용 왼쪽 끝부터 시작했고 세로 단추 줄이 없었다. File 탭은 "연 파일이고 오류·경고·정보를 모두 보이는 상태"일 때만 골라진 것으로 보였다.

## 바꾼 것

| 부분 | 0.221.0 | 0.222.0 |
| --- | --- | --- |
| 트리 왼쪽 | (없음) | 38 px 단추 줄. View Options(눈), Show Quick-Fixes(전구), Open Editor Preview |
| View Options | (없음) | 원본 목록. Warning과 Weak Warning은 File 탭의 경고와 정보를 보이거나 숨긴다. Severity는 끄면 위치 순서로 정렬한다(`problems.sortOrder`) |
| Show Quick-Fixes | (없음) | 고른 문제의 빠른 수정 목록을 연다(Code OSS `problems.action.showQuickFixes`) |
| File 탭 선택 | 연 파일 + 모든 심각도일 때만 | 연 파일만 보면 File. Warning을 꺼도 File이 골라진 채로 남는다 |
| Project Errors에서 File로 돌아올 때 | 모든 심각도를 켠다 | File 탭에서 고른 Warning, Weak Warning 표시를 되살린다 |
| Problems 트리에서 글자, Ctrl+F, Options의 Speed Search | 아무 일도 없다 | 트리 왼쪽 위에 Speed Search 상자. 파일 이름이나 문제 내용에 글자가 든 줄로 간다. Down/Up은 다음/이전 일치, Backspace는 한 글자 지우기, Escape·Enter·다른 곳 누르기는 닫기. 일치한 글자를 줄에 표시하고, 맞는 줄이 없으면 글자가 빨갛다 |
| Terminal 초점에서 위 표의 IDE 키 | 셸이 받는다 | 원본이 IDE에 넘기는 키는 그 모드의 IDE 명령으로 간다. 셸이 받는 키는 그대로 셸로 간다 |

## 시험

- `test/desktop-problems-header.test.js` 둘째 시험(브라우저): `va`를 치면 상자가 87,644 높이 30에 뜨고 선택이 Value of parameter … 줄로 간다. 글자는 트리와 Code OSS 필터로 가지 않는다. App.java와 그 줄의 일치 글자가 표시된다. 초점은 트리에 남는다. Down은 App.java로, Up은 다시 Value 줄로 간다. `z`를 더하면 맞는 줄이 없다고 표시되고 Backspace로 돌아온다. Escape는 닫고 표시를 지운다. Ctrl+F는 빈 상자를 연다. 다른 곳을 누르면 닫힌다. Options의 Speed Search도 같은 상자를 연다. 닫힌 뒤에는 화살표가 트리로 간다.
- `test/desktop-keyboard-defaults.test.js`: Terminal 초점에서 IDE로 가는 키가 IntelliJ IDEA 모드와 DataGrip 모드에서 위 표와 같고, 그 명령이 모두 `terminal.integrated.commandsToSkipShell`에 들어간다.
- `test/desktop-problems-header.test.js` 첫째 시험(브라우저): 단추 셋이 56,679 / 56,705 / 56,731에 24×26으로 있고 트리가 87부터 시작한다. Open Editor Preview는 비활성이다. View Options 목록이 원본과 같은 순서와 체크 표시다. 목록은 단추 왼쪽 끝에서 열린다. Warning을 끄면 File 탭이 골라진 채 경고가 숨는다. Project Errors로 가면 오류만 보이고, 그 상태에서 목록을 열면 File 탭의 표시가 그대로다. Severity를 끄면 `problems.sortOrder`가 position이 된다. File로 돌아오면 경고는 계속 숨어 있다. Show Quick-Fixes는 `problems.action.showQuickFixes`를 실행한다. 다른 도구 창이 오면 단추 줄이 사라진다.

## 남은 차이

- Open Editor Preview는 비활성이다. 원본처럼 Problems 안에 편집기를 나란히 띄우는 기능이 아직 없다.
- View Options의 Debugger Suggestion, Server Problem, Show Other Problems, Name, Group by Inspection은 기록된 표시대로 두고 비활성이다. Rocketbrain에는 그런 종류의 문제나 검사 이름이 없다.
- Security, Qodana 탭은 없다.
- Speed Search는 글자가 들어 있는지만 본다. 원본처럼 단어 머리글자나 낙타 표기로 맞추지는 않는다.
- DataGrip의 Terminal에서 Ctrl+Shift+F12는 보지 않았다. Rocketbrain은 전처럼 IDE로 보낸다.

## 설치본 결과

2026-12-12 CI 48926618891에서 만든 설치 파일(SHA-256 `b2892eb0726a52cf4c7b32423ceeb432a37fbcb4db3a16128acc7c8268335575`)을 격리 폴더에 설치하고, JSON 오류 3개가 든 `bad.json`과 오류 없는 `good.json`이 있는 폴더를 열어 확인했다.

- IntelliJ IDEA 모드에서 `bad.json`을 열고 Alt+6을 누르면 머리글이 Problems, `File 3`, Project Errors, 오른쪽 끝 Options(1286,530), Hide(1316,530)다. 트리 왼쪽에 View Options(60,564), Show Quick-Fixes(60,590), Open Editor Preview(60,616, 비활성)가 24×26으로 세로로 서고 트리는 x 91부터다.
- View Options를 누르면 단추 아래(60,265에서 위로 펼침, 180×327)에 Show, ✓Warning, ✓Debugger Suggestion(비활성), ✓Weak Warning, ✓Server Problem(비활성), ✓Show Other Problems(비활성), 구분선, Sort By, ✓Severity, Name(비활성), 구분선, Group by Inspection(비활성)이 나온다. Severity를 누르면 설정 `problems.sortOrder`가 `position`이 되고, 다시 열면 Severity 표시가 없다.
- 첫 문제 줄을 누르고 `va`를 치면 트리 왼쪽 위(91,529 88×30)에 `va` 상자가 뜨고 선택이 Value expected 줄로 간다. 일치 글자 `Va`가 표시되고 초점은 트리에 남는다. 일치 줄이 하나라 Down은 그 줄에 머문다. Escape로 닫힌다. Ctrl+F는 빈 상자를 열고, `ex`를 치면 지금 줄(Property expected)이 맞아 그대로 있다.
- 문제 줄을 고른 상태에서 Show Quick-Fixes는 활성이다. 눌러도 JSON 오류에는 고칠 거리가 없어 목록이 뜨지 않았다. 고칠 거리가 있는 경우는 설치본에서 아직 보지 않았다.
- Terminal에 초점을 두고 IntelliJ IDEA 모드에서 키를 눌렀다. Alt+6은 Problems, Alt+1은 Project, Shift+Escape는 Terminal 숨기기, Ctrl+Shift+A는 Search Everywhere의 Actions 탭, Ctrl+N은 Search Everywhere, Ctrl+Shift+F는 Find in Files로 갔다. Ctrl+E, Ctrl+Shift+E, Alt+2는 셸에 남았다.
- Database 모드에서는 Alt+1, Alt+8, Ctrl+N이 셸에 남고, Alt+4는 Files, Alt+6은 Problems, Shift+Escape는 Terminal 숨기기로 갔다.
- 이번 확인에서 Database 모드 Problems는 아직 Code OSS 머리글이었다. 이는 다음 판에서 다룬다.
