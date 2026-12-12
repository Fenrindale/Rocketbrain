# Desktop 0.220.0 Terminal 머리글의 세션 탭

0.220.0에서는 Terminal 도구 창 머리글을 원본처럼 그렸다. 제목, 세션마다 탭 하나, New Tab, New Predefined Session, Options, Hide 순서다. 0.219.0 설치본에서 찾은 DataGrip Files 머리글의 Hide Files 문제도 고쳤다.

## 원본 기록

2026-12-12 IntelliJ IDEA 2026.3에서 Alt+F12로 Terminal을 열어 숨은 데스크톱에서 관찰했다(`orig-idea/terminal-0219.png`, `orig-idea/tree-terminal-0219.json`).

- 머리글(49,633 1302×41): `Terminal` 제목(49,633 78×41), `Local` 탭(127,633 71×41, 고른 탭이라 테두리와 ×가 보인다), New Tab(198,641 26×24), New Predefined Session(224,641 26×24). 오른쪽 끝에 Options(1291,641)와 Hide(1317,641)가 있다.
- New Predefined Session 목록(`orig-idea/terminal-session-menu-0219.png`, 단추 바로 아래 164×145): Windows PowerShell, Command Prompt, Git Bash, Ubuntu-24.04, 구분선, Settings.
- Options 목록(`orig-idea/terminal-options-0219.png`): Terminal Engine, Settings, Close All, View Mode, Move to, Resize, Remove from Sidebar, Hide. 0.171.0에 기록한 것과 같다.
- `Local` 탭 오른쪽 클릭 목록(`orig-idea/terminal-tab-menu-0219.png`): Rename Session, Open as Editor Tab, Close Tab, Close All Tabs, Close Other Tabs, Split Right, Split Down, Select Next Tab, Select Previous Tab. 0.171.0에 기록한 것과 같다.

관찰 뒤 Terminal은 Shift+Escape로 숨기고 Project에 초점을 되돌렸다.

## 0.219.0까지

Terminal 머리글은 제목 다음에 Code OSS 단추가 있었다. 셸 이름 목록(powershell), New Terminal과 셸 고르기, Split Terminal, Kill Terminal, Views and More Actions… 다음에 Options와 Hide가 왔다. 터미널이 둘 이상이면 Code OSS는 터미널 오른쪽에 탭 목록을 따로 그렸다.

## 바꾼 것

| 부분 | 0.219.0 | 0.220.0 |
| --- | --- | --- |
| 제목 다음 | Code OSS 단추 | 세션마다 탭. 고른 탭은 테두리가 있고 ×가 보인다. 다른 탭은 마우스를 올리면 ×가 보인다 |
| 탭 이름 | (없음) | 첫 세션은 Local, 다음은 Local (2), Local (3). 목록에서 고른 셸은 그 이름. Rename Session으로 바꾼 이름은 그대로 |
| 탭 누르기 | (없음) | 그 세션으로 바꾸고 터미널에 초점 |
| 탭의 × | (없음) | 그 세션을 닫는다. 나눈 터미널도 함께 닫힌다 |
| 탭 오른쪽 클릭 | (없음) | 그 세션을 고르고 Rename Session 목록을 연다 |
| New Tab(+) | Code OSS New Terminal | 기본 셸로 새 세션 |
| New Predefined Session(⌄) | Code OSS 셸 고르기 | 단추 아래 목록. 찾은 셸 이름, 구분선, Settings |
| 터미널 오른쪽 탭 목록 | 둘 이상이면 보인다 | 없다(`terminal.integrated.tabs.enabled` 기본값 끔) |

Code OSS 터미널 묶음 하나를 세션 하나로 본다. Split Right로 나눈 터미널은 같은 탭에 남는다.

## Files 머리글의 Hide Files

0.219.0 설치본에서 DataGrip Files 머리글의 Hide Files는 Files가 활성이 아니어도 보였다. 0.220.0에서는 다른 Files 단추와 함께 Files가 활성이거나 마우스가 위에 있을 때만 보인다.

## 시험

- `test/desktop-terminal-header.test.js`(브라우저): 머리글이 Terminal, Local, Build(이름을 바꾼 세션), Local (2), New Tab, New Predefined Session, Options, Hide 순서다. Code OSS 단추는 숨는다. 고른 탭만 ×가 보인다. 탭을 누르면 그 세션이 활성이 되고 터미널에 초점이 간다. ×는 나눈 터미널까지 닫는다. New Tab은 `workbench.action.terminal.new`를 부른다. ⌄ 목록은 셸 이름, 구분선, Settings이고, 고른 셸로 만든 세션은 그 이름이 된다. 다른 도구 창이 오면 탭이 빠지고 원래 단추가 돌아온다.
- `test/desktop-tool-header-ui.test.js`(브라우저): Files 머리글의 Attach 단추 묶음, Hide Files, Hide가 함께 숨고 함께 보인다.
- `test/desktop-workbench.test.js`: 기본 설정에 `terminal.integrated.tabs.enabled: false`가 들어 있다.

## 남은 차이

- Settings는 Settings 창을 연다. 원본은 Tools > Terminal 쪽을 연다.
- 탭 끌어 옮기기, 두 번 눌러 이름 바꾸기, 가운데 단추로 닫기는 원본에서 확인하지 않았고 만들지 않았다.

## 설치본 결과

빌드 48915966917(커밋 46fa98f4)의 설치본을 1400×850 새 상태로 띄워 `menu-observe-db-import`를 열었다. setup SHA-256은 `6527cf10d89c6b1e4ac7fef1b71c92dcf0c768e72caf7149d6c0ffa52e393982`이다.

| 확인 | 결과 |
| --- | --- |
| Alt+F12로 연 Terminal 머리글 | Terminal(63,527), 고른 탭 Local(115,530 62×26, ×가 보인다), New Tab(179,531), New Predefined Session(207,531), Options(235,530), Hide(265,530). Code OSS 단추는 없다 |
| New Tab | Local (2) 탭이 생기고 골라진다 |
| New Predefined Session | 단추 아래(289,557 180×181) 목록. PowerShell, Windows PowerShell, Git Bash, Command Prompt, Ubuntu-24.04 (WSL), 구분선, Settings |
| 목록의 Command Prompt | Command Prompt 탭이 생기고 골라진다. 터미널에 `Microsoft Windows [Version 10.0.26100.9711]`이 나온다 |
| Local 탭 누르기 | Local이 골라지고 터미널 입력란에 초점이 간다 |
| Local (2) 탭 오른쪽 클릭 | Local (2)가 골라지고 목록(205,543 261×280)이 뜬다. Rename Session, Open as Editor Tab, Close Tab, Close All Tabs, Close Other Tabs(비활성), Split Right, Split Down(비활성), Select Next Tab, Select Previous Tab |
| Local (2)의 ×(248,543) | Local (2)가 닫히고 Local, Command Prompt가 남는다 |
| Database 모드, 아무 도구 창도 활성이 아닐 때 Files 머리글 | 보이는 단추가 없다. Hide Files도 숨는다 |

찾은 문제: Options와 Hide가 머리글 오른쪽 끝이 아니라 탭 바로 뒤에 붙는다(`s64/shots/three-tabs-0220.png`). 원본은 1291, 1317에 있다. Code OSS 단추를 숨기면서 Options를 오른쪽으로 밀던 자리가 사라졌다. 0.221.0에서 고친다.

확인하지 못한 것: Database 모드에서 편집기 빈 곳을 누른다는 것이 시작 화면의 New Data Source 단추(760,300)를 눌러 Data Sources 창이 열렸다. 그래서 Files가 활성일 때 Hide Files가 보이는지는 설치본에서 보지 못했다. 브라우저 시험으로만 확인했다.
