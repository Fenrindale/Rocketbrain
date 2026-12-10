# Desktop 0.171.0 도구 창 메뉴와 단축키 표기

0.171.0은 Project와 Database Explorer 말고 다른 도구 창의 머리글·Options 메뉴도 원본 기록을 따르게 하고, 메뉴와 툴팁의 단축키를 원본과 같은 글자로 쓴다.

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3을 격리 프로필로 숨은 데스크톱에 띄우고, 도구 창 단추마다 오른쪽 클릭 메뉴를 읽은 뒤 도구 창을 열어 머리글 오른쪽 클릭 메뉴와 머리글 Options 단추 메뉴를 읽었다. 행은 열기만 하고 누르지 않았다.

- IntelliJ IDEA: Project, Structure, Problems, Terminal, Version Control, Services, Notifications, Maven, Agent Sessions
- DataGrip: Database Explorer, Files, Agent Sessions. Database Output은 내용이 없어 열리지 않아 기록하지 못했다.

Agent Sessions는 Rocketbrain에 없는 도구 창이라 옮기지 않았다.

단축키 글자는 원본 메뉴를 화면으로 찍어 확인했다. 원본은 Ctrl+Alt+Shift 순서로 쓰고, Delete, Up, Down, Left, Right, Page Up, NumPad +, NumPad -, NumPad *, Ctrl+Shift+Quote처럼 키 이름을 쓴다. 문장부호는 글자 그대로 쓴다(Ctrl+., Ctrl+/, Alt+Shift+[, Ctrl+`). 두 번 누르는 키는 Shift Shift, 이어 누르는 키는 Alt+F1, 1로 쓴다.

## 바뀐 점

| 자리 | 0.170.0 | 0.171.0 |
| --- | --- | --- |
| 단축키 글자 | Code OSS 표기: Ctrl+Shift+Alt+I, Alt+Del, Ctrl+NumPad_Add, Ctrl+Alt+LeftArrow | 원본 표기: Ctrl+Alt+Shift+I, Alt+Delete, Ctrl+NumPad +, Ctrl+Alt+Left |
| Structure, Problems, Terminal, Version Control, Services, Notifications, Maven 머리글과 Options | Move to와 Hide만 있었다 | 원본의 행 순서와 구분선, 단축키. 동작이 없는 행은 비활성 |
| DataGrip Files 머리글과 Options | Move to와 Hide만 있었다 | 원본의 행 순서와 구분선 |
| Terminal 머리글 | 없음 | Rename Session, Open as Editor Tab, Close Tab, Close All Tabs, Split Right, Select Next Tab, Select Previous Tab이 터미널 동작을 실행한다. Options의 Close All은 모든 터미널을 닫는다 |
| Structure Expand All, Collapse All | 없음 | 구조 트리를 모두 펼치거나 접는다 |
| Resize | Project 창에만 있었다 | 기록한 모든 도구 창에 있다. 아래쪽 도구 창은 Stretch to Top/Bottom, 옆 도구 창은 Stretch to Left/Right, 아래쪽과 오른쪽은 Maximize Tool Window가 동작한다 |
| Speed Search, Maximize Tool Window 단축키 | Ctrl+F, Ctrl+Shift+' | 원본처럼 Ctrl+F or any symbol, Ctrl+Shift+Quote |
| Show List of Views | Group Tabs가 켜져 있으면 아무 일도 하지 않았다 | 원본처럼 보기 선택기 아래에 보기 목록을 연다 |
| 원본에 단축키가 없는 메뉴 행 | Rocketbrain 키맵의 키가 보였다(Copy Path/Reference…, Rebuild Project, Layouts > Default, Hide Bottom Tool Windows) | 원본처럼 키를 보이지 않는다. Shift Shift 같은 두 번 누르는 키는 그대로 보인다 |

단축키 글자는 Code OSS의 키 이름 표시 파일(src/vs/base/common/keybindingLabels.ts)에서 Windows와 Linux 표기만 바꾼다. 키를 누르면 일어나는 일과 키맵은 바뀌지 않았다.

## 남은 차이

- 비활성 행: 각 도구 창의 Speed Search, View Mode, Remove from Sidebar, Help, Terminal의 Close Other Tabs, Split Down, Terminal Engine, Settings, Problems와 Version Control의 탭 행, Services·Maven·Notifications 고유 행 등.
- 원본은 탭이 하나뿐인 도구 창에서 Close Other Tabs, Select Next Tab을 비활성으로 보인다. Rocketbrain Terminal은 탭 수와 상관없이 활성이다.
- Group Tabs가 켜진 상태에서 Project 트리의 Alt+Down 키는 원본에서 확인하지 못해 그대로 두었다.
- 실행 행 이름(Run 'observe.sql').

## 설치본 결과

CI 빌드(run 48561848176, 커밋 6c4f7baa)의 설치 파일을 격리 폴더에 설치하고, 숨은 데스크톱에서 CDP로 메뉴를 열어 원본 기록과 비교했다. 설치 파일 SHA-256은 49edbe2739b1d35f906c383d3fb5ce8b73f5d32b044a3da917caa31af6324966이다.

| 비교 | 0.170.0 | 0.171.0 |
| --- | --- | --- |
| 메인 메뉴 단축키(IntelliJ IDEA, 편집기에 포커스) | 161/201 | 196/197 |
| 오른쪽 클릭 메뉴 단축키, Java | 88/108 | 109/109 |
| 오른쪽 클릭 메뉴 단축키, Database | 73/95 | 95/95 |
| 거터·탭 바·Project 머리글 메뉴(unit 2), Database | 11/11 메뉴, 59/59행. Resize 하위 메뉴가 열리지 않음 | 13/13 메뉴, 69/69행 |
| 도구 창 머리글·Options(unit 3), Java | 기록 없음 | Project, Problems, Terminal, Version Control의 단추·머리글·Options 메뉴가 원본 순서와 같다 |

메인 메뉴에서 남은 한 행은 Window > Layouts > Default다. 원본은 키가 없는데 Restore Default Layout의 Shift+F12가 보인다. unit 2의 Speed Search는 원본 관찰 에이전트가 Ctrl+F로 읽지만 원본 화면은 Ctrl+F or any symbol이라 Rocketbrain과 같다.

눌러서 확인한 행:

- Project 머리글의 Show List of Views: Group Tabs가 켜진 상태에서 Project, Packages, Project Files, Open Files 목록이 열린다.
- Terminal 머리글의 Split Right: 터미널이 1개에서 2개가 된다. Close Tab: 다시 1개가 된다.
- Terminal Options > Resize > Maximize Tool Window: 아래쪽 도구 창 높이가 292px에서 776px이 되고, 다시 누르면 292px로 돌아온다.

설치본에서 찾은 결함:

- 오른쪽 도구 창 막대가 창 오른쪽 끝을 덮는다. Structure, Maven처럼 오른쪽에 열린 도구 창은 머리글의 Options 단추가 막대 밑에 들어가 누를 수 없고, 내용 오른쪽 42px이 가려진다. 그래서 Structure와 Maven의 머리글·Options 메뉴와 Structure의 Expand All, Collapse All은 설치본에서 확인하지 못했다.
- 오른쪽·아래쪽 도구 창 머리글에 Code OSS의 도구 창 탭 줄이 남아 있다. DataGrip Files 머리글의 빈 곳을 오른쪽 클릭하면 원본 메뉴 대신 Code OSS 메뉴(Activity Bar Position, Move Secondary Side Bar Left 등)가 열린다.
- Services와 Notifications는 Java 모드 도구 창 막대에 단추가 없다. 원본 IntelliJ IDEA는 왼쪽 아래에 Services, 오른쪽에 Notifications 단추가 있다.

이 결함들과 Layouts > Default는 0.172.0에서 고친다.
