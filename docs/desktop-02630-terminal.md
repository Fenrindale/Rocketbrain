# Desktop 0.263.0 Tools › Terminal

두 모드 설정 창에 원본의 Tools › Terminal 페이지를 넣었다. Rocketbrain 터미널에 실제로 적용되는 줄은 편집기의 터미널 설정과 새 세션 이름이다. 나머지는 기록된 표시로 비활성이다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-terminal-0263.png`, `.json`, `.txt`.
  - 대화상자 높이 아래의 줄까지 Tab으로 내려가 다시 찍은 것: `-lower-0263.png`, `.json`.
  - Terminal engine 목록(Reworked, Classic): `orig-idea/settings-terminal-engine-0263.png`.
  - Cursor shape 목록(Block, Underline, Vertical): `orig-idea/settings-terminal-cursor-0263.png`.
- DataGrip: `orig-dg/settings-terminal-0263.png`, `.json`, `.txt`. Add project JDK to PATH와 `node_modules/.bin` 줄이 없다.
- 위에서부터 Terminal engine 콤보가 있다. 그 아래에 묶음 넷이 있다.
  - Command Completion: 입력하며 완성 팝업 보이기와 그 아래 라디오 둘(Always, Only for parameters), 단축키 콤보가 붙은 상자, Insert suggestion with 콤보.
  - Project Settings: Start directory, Environment variables. 둘 다 같은 열에서 시작하는 512px 칸이다.
  - Font Settings: Font와 Fallback 콤보, Size, Line height, Column width 칸, Configure colors… 링크.
  - Application Settings: Shell path 콤보, Default tab name 칸, 프로그램 제목을 탭 이름으로 쓰는 상자와 라디오 둘, Enforce minimum contrast ratio 상자와 4.5 칸, 상자 아홉 줄(Override IDE shortcuts 뒤에 Configure terminal keybindings 링크), IntelliJ IDEA만 있는 두 줄, Cursor shape 콤보.
- 자리(제목 띠 아래 기준, IntelliJ IDEA).
  - Terminal engine 61.5, Command Completion 115.5, 첫 상자 144.5, Only for parameters 202.5, 단축키 상자 237.5, Insert suggestion with 277.5.
  - Project Settings 331.5, Start directory 365.5, Environment variables 405.5.
  - Font Settings 460.5, Font 495.5, Size 534.5, Configure colors… 569.5.
  - Application Settings 618.5, Shell path 652.5, Default tab name 692.5, 제목 상자 727.5, 라디오 756.5·785.5, 대비 상자 819.5.
  - 그 뒤 상자들은 29px 간격이고 콤보가 붙은 Move focus to the Editor with는 35px 아래다. Cursor shape는 1219.5(DataGrip 1161.5).

## 바꾼 것

- 트리에서 두 모드 모두 Tools › Actions on Save 다음, Advanced Settings 앞에 있다.
- Rocketbrain 동작이 있는 줄.
  - Start directory: `terminal.integrated.cwd`. 비우면 설정을 지워 프로젝트 폴더에서 시작한다.
  - Size, Line height: `terminal.integrated.fontSize`, `terminal.integrated.lineHeight`.
  - Shell path: `terminal.integrated.defaultProfile.windows`. 목록은 PowerShell, Command Prompt, Git Bash와 지금 값이다. PowerShell을 고르면 설정을 지운다.
  - Default tab name: 새 설정 `rocketbrain.terminal.defaultTabName`(기본 `Local`). 터미널 머리글 탭이 이 이름을 쓰고, 같은 이름이 겹치면 `Shell (2)`처럼 번호를 붙인다. 이름 있는 셸로 연 세션과 이름을 바꾼 세션은 그대로다.
  - Enforce minimum contrast ratio와 그 칸: `terminal.integrated.minimumContrastRatio`. 상자를 끄면 1을 쓰고 칸을 비활성으로 한다. 켜면 칸의 값을 쓴다.
  - Copy to clipboard on selection: `terminal.integrated.copyOnSelection`.
  - Paste on middle mouse button click: `terminal.integrated.middleClickBehavior`(`paste`, `default`).
  - Override IDE shortcuts: `terminal.integrated.sendKeybindingsToShell`.
  - Shell integration: `terminal.integrated.shellIntegration.enabled`.
  - Cursor shape: `terminal.integrated.cursorStyle`. Block은 `block`, Underline은 `underline`, Vertical은 `line`이다.
- 나머지 줄과 두 링크는 동작이 없어 기록된 값으로 비활성이다.
- 줄 설명은 Rocketbrain 문장이다.
- 설정 행에 `lift`를 더했다. 상자와 콤보가 한 줄에 있는 행을 원본처럼 앞 행에 붙이는 값이다.
- 상자와 그 뒤 숫자 칸이 한 값을 나누어 쓰게 했다. 전에는 상자 뒤 목록만 됐다. 상자의 켜짐은 값을 문자열로 비교한다.
- 0.262.0 설치본에서 찾은 차이를 고쳤다. File Types의 Add Wildcard와 Edit Wildcard 창이 큰 대화상자 높이(650px)로 열렸다. 이제 원본(`orig-idea/file-types-add-wildcard-0262.json`)처럼 397×132이고, 제목 띠 40px 아래 8px에 이름과 34px 칸, 그 아래 8px에 OK와 Cancel이 있다.

## 시험

- `test/desktop-workbench-terminal.test.js`
  - 두 모드의 묶음 이름, 엔진 목록, 비활성 줄과 동작 있는 줄, 기본값, Cursor shape 목록, 두 링크를 본다. DataGrip에는 IntelliJ IDEA만 있는 두 줄이 없다.
  - 동작 있는 줄을 바꾸면 Apply 전에는 쓰지 않고, Apply하면 각 설정에 맞는 값이 들어간다.
  - 대비 상자를 끄면 1을 쓰고 칸이 비활성이 된다. 1인 상태에서 켜면 4.5를 쓴다.
  - Start directory와 Shell path를 비우면 설정을 지운다.
  - 터미널 세션 이름이 Default tab name을 따르고 번호를 붙인다.
- `test/settings-editor-general-layout.test.js`: 두 모드에서 엔진, 묶음 제목, 모든 줄 자리가 원본과 1.5px 안이다.
- `test/settings-editor-general-layout.test.js`: Add Wildcard 창의 폭, 높이, 칸과 OK 자리가 원본과 1.5px 안이다. 고치기 전에는 413×650이었다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- `test/desktop-workbench-settings-form.test.js`, `test/desktop-workbench-settings-tree.test.js`: 두 모드 트리 맨 윗줄에 Tools가 Advanced Settings 앞에 있다.
- 오프라인 시험 전체: 4,994개 중 4,652개 통과, 338개 건너뜀, 4개 실패. 둘은 전부터 있던 Project Space 관찰 시험이다. 나머지 둘은 트리 맨 윗줄 순서 시험으로, Tools가 생긴 것을 넣어 고친 뒤 통과했다. Add Wildcard 크기를 고친 다음 배치, File Types, Terminal, 설정 트리 시험을 다시 돌려 모두 통과했다.

## 남은 차이

- Terminal engine, 명령 완성, Environment variables, Font와 Fallback, Column width, Configure colors…, 탭 제목 규칙, 소리, 세션 종료, 마우스 보고, 편집기로 포커스 옮기기, 하이퍼링크, JDK와 `node_modules/.bin` 경로는 동작이 없다.
- Shell path는 원본처럼 실행 파일 경로가 아니라 편집기의 셸 프로필 이름을 고른다.
- Start directory가 비어 있을 때 원본은 프로젝트 경로를 칸에 보이지만 Rocketbrain은 빈 칸으로 둔다.
- 원본 페이지 제목 옆의 프로젝트 표시는 없다.

## 설치본 결과

- CI 실행 49084135742, 산출물 16664052327. 설치 파일 SHA-256은 `c8f520ca1509557067e9b44b74d693ef29b596a1b5fe441d775e25e66c6691fc`이다. 제품 0.263.0, 확장 0.305.122로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s114. Ctrl+Alt+S로 설정을 열고 트리에서 Tools를 펼쳐 Terminal을 눌렀다. 트리 줄과 페이지 제목에 프로젝트 표시가 있다.
  - Default tab name을 `Shell`, Size를 16으로 고쳐 치고, Shell path에서 Command Prompt, Cursor shape에서 Vertical을 고르고, Enforce minimum contrast ratio를 껐다. 숫자 칸은 4.5를 둔 채 비활성이 되고 아래에 "5 pending changes"가 보였다.
  - Apply 후 settings.json에 `rocketbrain.terminal.defaultTabName: "Shell"`, `terminal.integrated.fontSize: 16`, `terminal.integrated.defaultProfile.windows: "Command Prompt"`, `terminal.integrated.cursorStyle: "line"`, `terminal.integrated.minimumContrastRatio: 1`이 들어갔다.
  - 설정을 닫고 Alt+F12를 누르자 Terminal 머리글 탭이 `Shell`이고 셸은 `cmd.exe`다. 글자가 커지고 커서가 세로줄이다. + 단추로 연 두 번째 세션은 `Shell (2)`다.
- DataGrip 모드: 같은 페이지가 Tools 아래에 있고 Add project JDK to PATH와 `node_modules/.bin` 줄이 없다.
- Add Wildcard 창은 397×132이고, 칸 가운데가 위에서 66, OK가 108이다(원본 65, 107).
- 찾은 차이.
  - 페이지 전체가 원본보다 20px 아래에 있다(Terminal engine 81.5, 원본 61.5). 배치 시험이 쓰는 HTML 변환이 프로젝트 표시가 붙은 페이지 제목의 글자를 빠뜨려, 시험에서만 제목 줄이 14px로 낮았다. 0.264.0에서 변환을 고치고 첫 줄 자리를 다시 맞춘다.
  - Add Wildcard 칸이 이름에 밀려 원본(150px)보다 좁다. 0.264.0에서 고친다.
