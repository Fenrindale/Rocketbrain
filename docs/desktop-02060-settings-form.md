# Desktop 0.206.0 Settings 폼 배치와 터미널의 Ctrl+Tab

0.206.0에서는 Settings 창에서 목록으로 만든 페이지(Editor Tabs, General, Appearance 등)가 원본 IntelliJ IDEA와 DataGrip의 폼처럼 놓인다. 체크박스는 이름 앞에 오고, 다른 항목은 `이름: [값]`으로 한 줄에 놓인다. 항목마다 붙던 설명 줄은 툴팁으로 옮겼다.

## 원본 기록

IntelliJ IDEA 2026.3 Settings › Editor › General › Editor Tabs(`orig-idea/settings-editor-tabs-0201.png`):

- 페이지 위쪽에 `Editor › General › Editor Tabs` 경로가 있다.
- `Appearance` 묶음 제목 오른쪽으로 가는 줄이 있고, 그 아래 항목이 24px 들여 놓인다.
- `Tab placement: [Top ▾]`처럼 이름 뒤에 쌍점과 콤보가 한 줄에 온다.
- 체크박스는 `☐ Show pinned tabs in a separate row`처럼 상자가 이름 앞에 온다.
- 항목 사이에 가로줄이 없다. 대부분의 항목 아래에 설명이 없고, `Enable preview tab`처럼 일부만 회색 설명이 있다.

## 0.205.0까지의 배치

0.202.0 설치본(`s45-db/shots/settings-editor-tabs-0202.png`)에서 같은 페이지는 이름이 왼쪽, 값이 오른쪽 칸에 있고, 항목마다 회색 설명 줄과 위쪽 가로줄이 있었다. 체크박스는 이름 오른쪽 칸에 있었다.

## 바꾼 것

| 부분 | 0.205.0 | 0.206.0 |
| --- | --- | --- |
| 체크박스 | 이름 오른쪽 칸 | 이름 앞 |
| 콤보, 숫자, 글자 칸 | 이름 왼쪽 칸, 값 오른쪽 칸(칸 너비 가득) | `이름: [값]` 한 줄, 값은 내용 너비 |
| 설명 | 항목마다 회색 줄 | 툴팁. 정책으로 관리되거나 현재 프로젝트 값이 덮을 때만 줄로 보인다 |
| 묶음 제목 | 굵은 글자 | 회색 글자와 오른쪽으로 가는 줄, 그 아래 항목은 24px 들여 놓음 |
| 항목 사이 | 가로줄 | 없음 |

목록으로 만든 페이지만 바뀐다. Keymap, Plugins, File Colors처럼 따로 그리는 페이지는 그대로다.

## 터미널에서 Ctrl+Tab

0.205.0 설치본에서 터미널에 초점이 있으면 Ctrl+Tab이 셸로 가서 Switcher가 열리지 않았다. 원본 IntelliJ IDEA에서 Alt+F12로 터미널을 열고 Ctrl+Tab을 누르면 Switcher가 열리고 Files 목록에 초점이 간다. 같은 터미널에서 Ctrl+E와 Ctrl+Shift+E는 팝업을 열지 않고 셸로 간다.

0.206.0에서는 Switcher 명령을 터미널이 셸로 보내지 않는 명령 목록(`terminal.integrated.commandsToSkipShell`)에 넣었다. Recent Files와 Recent Locations는 넣지 않았다.

## 시험

- `test/desktop-workbench-settings-form.test.js`: Editor Tabs의 체크박스 행 종류, 툴팁, 숨긴 설명, 콤보 행 종류, 현재 프로젝트 값이 덮을 때 보이는 설명.
- 기존 Settings 시험 51개가 그대로 통과한다.
- `test/desktop-extension-profile.test.js`: Switcher 명령이 터미널 건너뛰기 목록에 있고 Recent Files 명령은 없는 것.

## 남은 차이

- 원본 Editor Tabs의 `Show tabs in`은 라디오 단추다. Rocketbrain은 콤보다. 0.208.0에서 라디오로 바꿨다([desktop-02080-editor-tabs-page.md](desktop-02080-editor-tabs-page.md)).
- 원본에 없는 `Settings for [This application]` 줄이 페이지 위쪽에 남아 있다.
- 원본에서 설명 줄이 있는 항목(`Enable preview tab` 등)도 Rocketbrain은 툴팁으로만 보인다.

## 설치본 결과

빌드 48828306352(커밋 8045af55)의 설치본을 1400×850 새 상태로 띄워 IntelliJ IDEA 모드로 두었다. setup SHA-256은 `68d0a9b623ce32b75a506fc6e661ba1b4ad773618fc48cdf17e8e2daae17f421`이다.

| 확인 | 결과 |
| --- | --- |
| Ctrl+Alt+S › Editor › General › Editor Tabs | `Tab placement: [Top]`, `Side tab width: [220]`, `Show tabs in: [One row]`, `When one row does not fit: [Scroll tabs panel]`가 이름 뒤에 값이 오는 한 줄로 놓인다. 체크박스 세 개는 상자가 이름 앞(448)에, 이름은 472에 있다. 설명 줄은 모두 숨고 툴팁에 있다 |
| Closing Policy 묶음 | 회색 제목 오른쪽으로 줄이 가고, 그 아래 세 항목이 24px 들여 놓인다 |
| `Show file icon` 이름 누르기 | 체크가 풀리고 Apply가 켜진다. Cancel로 닫아 바꾸지 않았다 |
| 터미널(Alt+F12)에 초점을 두고 Ctrl+Tab | **Switcher가 열리지 않는다.** 건너뛰기 목록에는 Switcher 명령이 들어 있지만, Ctrl+Tab 키 바인딩 조건에 `!terminalFocus`가 있어 터미널에서는 명령이 정해지지 않는다. 0.207.0에서 터미널용 바인딩을 더해 고친다 |

화면은 `s49-java/shots/settings-form-0206.png`에 남겼다. 이번에는 확장 호스트가 4초 만에 떴다.
