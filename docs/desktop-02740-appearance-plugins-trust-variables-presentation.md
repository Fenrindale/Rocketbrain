# Desktop 0.274.0 Appearance & Behavior › Required Plugins, Trusted Locations, Path Variables, Presentation Assistant

두 모드 설정 창의 Appearance & Behavior 아래, Quick Lists 다음에 원본의 네 페이지를 넣었다. Trusted Locations는 Rocketbrain의 작업 영역 신뢰 목록을 보여 주고 바꾼다. 나머지 셋은 Rocketbrain에 해당 동작이 없어 원본 값으로 비활성이다.

## 원본 기록

- `orig-dg/settings-{required-plugins,trusted-locations,path-variables,presentation-assistant}-0274.png`, `.json`. 페이지는 x 251에서 시작하고 폭은 625px다.
- `orig-idea/`의 같은 이름 기록. 페이지는 x 265에서 시작하고 폭은 611px다. 페이지 안의 배치는 DataGrip과 같다.
- Required Plugins
  - 위에 두 줄 설명이 있다.
  - 그 아래 틀에 Add, Remove, Edit 띠와 빈 목록이 있다. 목록 가운데 "Nothing to show"가 나온다.
  - 제목 옆에 프로젝트 표시가 있다.
- Trusted Locations
  - 위에 한 줄 설명이 있다.
  - 그 아래 틀에 Add, Remove, Up, Down 띠와 경로 목록이 있다. 줄 높이는 24px다.
  - Add는 "New Trusted Location" 창(안쪽 360×132)을 연다. 창에는 폴더 찾기 아이콘(풍선 "Browse… (Shift+Enter)")이 붙은 경로 칸, OK, Cancel이 있다. Escape로 닫았다.
- Path Variables
  - 틀에 Add, Remove, Edit 띠와 Name|Value 표가 있다. Value 열은 x 564에서 시작한다.
  - 표 아래에 Ignored Variables: 칸과 그 밑의 한 줄 주석이 있다.
  - 기록한 표의 한 줄은 그 컴퓨터의 설치 경로라 옮기지 않았다.
  - 제목 옆에 프로젝트 표시가 있다.
- Presentation Assistant
  - Show action names and shortcuts in popup 상자(꺼짐)가 있다.
  - Popup size: Medium, Display for: 4 seconds, Position: Bottom Center가 있다.
  - Keymaps 구분선 아래에 Main: Windows와 Label: Win/Linux가 있다.
  - 그 아래 Additional: 상자(꺼짐)와 그에 딸려 꺼진 macOS 선택, Label: macOS가 있다.
- 원본 상자(JBCheckBox)는 자리의 왼쪽 끝에서 4px 안쪽에 16px 네모를 그린다(`orig-dg/settings-other-0271.png`: 자리 271, 네모 275~290).

## 바꾼 것

- 네 페이지는 두 모드 트리에서 Quick Lists와 Keymap 사이에 원본 순서로 있다.
- 새 모듈 `desktop/workbench/rocketbrainAppearancePages.ts`가 Required Plugins, Trusted Locations, Path Variables를 그린다. Presentation Assistant는 Database 페이지들의 줄 배치 모듈을 함께 쓴다.
- Trusted Locations
  - 목록은 Code OSS 작업 영역 신뢰가 믿는 폴더들이다.
  - 줄을 고르면 Remove가 켜진다. Up은 첫 줄이 아닐 때, Down은 마지막 줄이 아닐 때 켜진다.
  - 목록에서 위아래 화살표로 줄을 옮겨 고르고, Delete로 지우고, Alt+Insert로 New Trusted Location을 연다.
  - 바꾼 목록은 Apply 때 작업 영역 신뢰에 한 번에 저장된다. 원래 순서로 되돌리면 바꿀 것이 없는 것으로 본다. Revert changes는 저장된 목록으로 돌린다.
  - New Trusted Location
    - 원본 자리에 경로 칸, 폴더 아이콘, OK, Cancel이 있다.
    - 폴더 아이콘과 Shift+Enter는 Code OSS의 폴더 고르기 창을 열어 고른 경로를 칸에 넣는다.
    - OK와 칸 안의 Enter는 경로를 목록 끝에 더한다. 전체 경로가 아니면 "Enter the full path of a local folder."를, 이미 있는 폴더면 "This folder is already trusted."를 단추 옆에 보이고 창을 닫지 않는다.
    - Escape와 Cancel은 이 창만 닫는다.
- Required Plugins와 Path Variables
  - 목록과 단추가 비활성이고 비어 있다.
  - Required Plugins의 두 줄 설명은 Rocketbrain의 말로 썼다.
  - Path Variables의 칸은 비활성이고, 밑의 주석은 Rocketbrain의 말로 썼다.
- Presentation Assistant
  - 모든 줄이 원본 값으로 비활성이다.
  - IntelliJ IDEA 모드에서는 Keymaps 구분선이 페이지 폭(611px)에 맞게 짧다.
- 페이지 폭은 모드마다 원본을 따른다. 틀과 빈 목록 글은 DataGrip 625px, IntelliJ IDEA 611px이고, Path Variables 칸은 529px과 515px이다.
- Database 페이지들과 Presentation Assistant의 상자 네모를 원본처럼 자리 왼쪽 끝에서 4px 안쪽에 16px로 그린다. 상자 이름의 자리는 그대로다.
- 설정 검색이 네 페이지의 줄 이름으로 페이지를 찾는다.

## 0.273.0 차이 고침

- 0.273.0 설치본의 CSV Formats는 형식 목록, Quotation 줄, 미리보기 글과 격자를 대화상자 글꼴로 썼다. 원본처럼 편집기의 고정폭 글꼴로 바꿨다. 띠 이름과 격자의 열 이름은 대화상자 글꼴 그대로다.

## 시험

- `test/desktop-workbench-appearance-pages.test.js`
  - Trusted Locations: 단추가 켜지고 꺼지는 조건, Up, Down, Remove, Delete 키, Apply 때만 저장, 원래 목록으로 돌아왔을 때와 Revert changes를 확인한다.
  - New Trusted Location: 전체 경로 검사, 대소문자 무시 중복 검사, 폴더 고르기, Enter, Escape, Alt+Insert, Cancel을 확인한다.
  - Required Plugins, Path Variables, Presentation Assistant: 두 모드에서 값과 비활성을 확인한다.
- `test/settings-editor-general-layout.test.js`
  - 세 목록 페이지의 틀, 도구 단추, 설명 줄, 빈 목록 글, 표 머리, 목록 줄, Ignored Variables 칸과 주석이 두 모드에서 원본과 1.5px 안이다.
  - Presentation Assistant의 상자, 이름, 선택, 칸, 구분선이 두 모드에서 원본과 1.5px 안이다.
  - 상자 줄은 자리의 왼쪽 끝을 재고, 네모가 그 4px 안쪽에 있는지도 본다.
- `test/desktop-settings-catalog.test.js`, `test/desktop-workbench-settings-tree.test.js`: 두 모드 트리에서 네 페이지가 원본 자리에 있다.

## 설치본 결과

- CI 실행 49123255911, 산출물 16680597637. 설치 파일 SHA-256은 `c1a6c08a6104b1300cb32808c478938c069778c036c1fbd962aa3853af23cfa5`이다. 제품 0.274.0, 확장 0.305.133으로 격리 폴더에 설치했다.
- 새 프로필 s125에서 IntelliJ IDEA 모드와 DataGrip 모드를 모두 봤다.
- 두 모드 트리에서 Quick Lists 다음이 Required Plugins, Trusted Locations, Path Variables, Presentation Assistant 순서다.
- 자리를 두 모드에서 쟀다. 모두 원본과 1.5px 안이다.
  - Required Plugins 11개, Trusted Locations 9개, Path Variables 18개, Presentation Assistant 36개다.
  - Presentation Assistant의 9개 컨트롤은 모두 비활성이고 잘린 이름은 없다.
  - 상자 네모는 자리 왼쪽 끝에서 4px 안쪽에 16px로 그려진다.
- 제목 옆 프로젝트 표시는 Required Plugins와 Path Variables에만 있다.
- Trusted Locations 동작을 확인했다.
  - 처음 목록은 비어 있었고 Add만 켜져 있었다.
  - Add로 New Trusted Location이 360×132로 열렸다. 경로 칸, 폴더 아이콘, OK의 자리가 원본과 1px 안이다.
  - "relative"를 넣고 OK를 누르면 "Enter the full path of a local folder."가 나오고 창이 남았다.
  - QA 폴더 경로를 넣고 Enter를 누르면 목록 끝에 골라진 채 더해지고 Remove가 켜졌다.
  - Apply 뒤 "1 changes applied."가 나왔다. 설정 창을 닫았다 다시 열어도 그 줄이 남아 있었다.
  - 줄을 고르고 Remove, Apply를 누르니 목록이 다시 비었다.
- DataGrip 모드의 0.273.0 차이 고침도 확인했다.
  - CSV Formats의 형식 목록, 미리보기 글, 격자 칸은 Consolas다.
  - 띠 이름과 격자 열 이름은 대화상자 글꼴이다.
- 다음 판에서 고칠 차이
  - 잘못된 경로로 OK를 누른 뒤 입력 초점이 경로 칸에서 빠졌다.
  - 줄을 마우스로 고른 뒤 목록 초점이 빠져 Delete 키가 듣지 않았다.
  - 다시 연 목록에서 드라이브 글자가 소문자(d:\)로 보였다.

## 남은 차이

- Required Plugins, Path Variables, Presentation Assistant에는 Rocketbrain 동작이 없다.
- New Trusted Location의 경로 칸 자동 완성과 원본 폴더 고르기 창은 Code OSS 것으로 대신한다.
- Trusted Locations 목록에서 경로를 두 번 눌러 고치는 동작은 원본에서 관찰하지 않아 넣지 않았다.
- Appearance & Behavior › Accessibility는 다음 단위로 미뤘다.
