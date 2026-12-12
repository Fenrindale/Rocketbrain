# Desktop 0.252.0 Editor › General › Sticky Lines와 설정 페이지의 설명 간격

설정 창에 Editor › General › Sticky Lines 페이지를 원본 IntelliJ IDEA와 DataGrip의 자리와 순서대로 넣었다. 0.251.0 설치본에서 원본과 어긋난 Code Completion 페이지의 세로 간격과 Insert selected suggestion 기본값도 고쳤다.

## 원본 기록

- `orig-idea/settings-sticky-lines-0251.png`, `.json`: Show sticky lines while scrolling 아래에 들여쓴 Maximum number of lines: 값 칸(5), Languages: 이름 줄, 언어 체크 상자 12개가 세 열에 열 순서로(CSS, Groovy, HTML, Java / JavaScript, JSON, Kotlin, Markdown / TypeScript, XHTML, XML, YAML) 있고, 맨 아래 Manage colors 링크가 있다. 모든 상자가 켜져 있다.
- `orig-dg/settings-sticky-lines-0251.png`, `.json`: DataGrip은 HTML, JSON, Markdown / SQL, XHTML, XML / YAML 일곱 개를 세 줄씩 놓는다.
- `orig-idea/settings-sticky-lines-on-0251.png`, `-off-0251.png`, `.json`: 첫 상자를 끄면 값 칸과 그 이름, Languages:, 언어 상자가 모두 비활성이 된다. 기록할 때 첫 상자를 눌렀다가 다시 눌러 되돌리고 Escape로 닫았다.
- 줄 자리는 제목 띠 아래에서 잰 가운데 값이다. 첫 상자 53.5, 값 칸 87.5, Languages: 122.5, 언어 줄 151.5부터 29px마다, Manage colors는 마지막 줄 37px 아래다. 열은 앞 열의 가장 넓은 상자 끝에서 56px 뒤에 시작한다.
- Code Completion 간격은 0.251.0 문서의 원본 기록을 다시 썼다. 체크 상자 설명은 상자 2px 아래에서 15px 줄로 시작하고 최대 420px 너비에서 줄을 바꾸며, 다음 줄은 설명 10px 아래에서 시작한다. 이름 줄(Automatically insert single suggestions for:)은 위 8px, 아래 4px이다. Editor › Editor Tabs의 Enable preview tab, Appearance의 Use project colors in main toolbar 설명도 원본에서 두 줄이다.

## 바꾼 것

- Sticky Lines 페이지를 Smart Keys 다음에 넣었다.
  - Show sticky lines while scrolling: `editor.stickyScroll.enabled`.
  - Maximum number of lines: `editor.stickyScroll.maxLineCount`(1–20).
  - 언어 상자는 그 언어에서만 `editor.stickyScroll.enabled`를 쓴다. 끄면 그 언어 값으로 false를 쓰고, 다시 켜면 그 언어 값을 지운다. Kotlin은 Rocketbrain이 .kt 파일에 붙이는 언어를 쓴다. XHTML은 해당 언어가 없어 기록된 표시로 비활성이다.
  - 첫 상자를 끄면 원본처럼 그 아래 줄이 비활성이 되고 흐리게 보인다.
  - Manage colors는 비활성 링크로 자리를 지킨다.
- 설정 페이지 간격.
  - 제목 바로 아래 안내 글은 원본처럼 2px 올라갔다.
  - 묶음 제목 줄은 17px이다.
  - 이름 줄은 아래 틈을 4px로 줄여 다음 줄이 25px 아래에 온다.
  - 체크 상자 설명은 15px 줄, 위 2px, 아래 10px, 최대 너비 420px이다.
  - 이름 없는 라디오 묶음은 위 체크 상자와 29px 떨어지고, 이름 있는 라디오 묶음의 이름은 체크 상자 이름 자리에 선다.
  - 페이지 첫 줄이 체크 상자면 묶음 제목 자리에 선다.
  - 한 열로 선 목록은 40px마다 선다. 그 뒤 구분선, 체크 상자 아래 표의 위아래 틈을 원본에 맞췄다.
- Code Completion 페이지마다 다른 원본 간격은 줄 설정으로 넣었다. Inline 안내 글 아래 5px, Configure a custom model in의 작은 회색 글, Next Edit Suggestions 위 11px, DataGrip Sort Suggestions with ML 위 6px, Mark position changes in the completion popup 위 8px, 별칭 표 높이 150px이다.
- Only type-based completion, Synchronize inline and popup completion, DataGrip Inline의 언어 안내, Enable preview tab, Use project colors in main toolbar 설명을 원본처럼 두 줄이 되게 Rocketbrain의 말로 다시 썼다.
- Insert selected suggestion by pressing space, dot, or other context-dependent keys는 원본처럼 기본으로 꺼져 있다(`editor.acceptSuggestionOnCommitCharacter` 기본값 false).

## 시험

- `test/desktop-workbench-sticky-lines.test.js`: 두 모드의 줄과 언어 열, 첫 상자를 끄면 비활성이 되는 줄, 언어 상자가 쓰고 지우는 언어 설정.
- `test/settings-editor-general-layout.test.js`: 시험 작업대의 설정 창이 그린 페이지를 HTML로 옮겨 Chromium에서 작업대 스타일로 배치한다. Code Completion Popup(두 모드)과 Inline(두 모드), Sticky Lines(두 모드)의 줄 가운데가 원본과 1.5px 안이고, 언어 열이 원본 간격으로 선다.
- `test/settings-page-title-layout.test.js`: Editor › Code Editing 배치 시험이 그대로 통과한다.
- `test/desktop-workbench.test.js`: 작업대 기본값에 `editor.acceptSuggestionOnCommitCharacter: false`가 있다.
- `test/desktop-settings-catalog.test.js`: 페이지 순서에 Sticky Lines가 있다.

## 남은 차이

- DataGrip Sticky Lines의 세 번째 열(YAML)은 원본보다 16px 오른쪽이다. 원본은 이 열만 앞 열과 39px 떨어져 있다.
- DataGrip Code Completion SQL 묶음의 라디오 단추는 이름과 23.6px 떨어져 있다. 원본 화면에서는 약 23.5px이고 Editor › Code Editing 원본에서는 25px이다.
- Sticky Lines 언어 목록에서 Rocketbrain에 없는 언어(XHTML)는 동작하지 않는다.

## 설치본 결과

CI 실행 49031302160(커밋 a8367bb4)의 설치 파일(SHA-256 20f3a9ad…74db)을 격리 폴더에 설치하고, 폴더를 연 창에서 두 모드를 확인했다.

- 트리에서 Sticky Lines가 Smart Keys 다음에 있다.
- Sticky Lines 줄 가운데는 Java 모드에서 첫 상자 53.5, 값 칸 87.5, Languages: 121.7, 언어 줄 150.8부터 29px마다, Manage colors 274.8이다. Database 모드는 Manage colors가 245.8이다. 원본과 1px 안이다. 열은 Java 모드에서 첫 열 뒤 121px, 142px, Database 모드에서 141px, 263px 떨어져 있다.
- Java 상자를 끄고 Apply를 누르면 사용자 설정에 `"[java]": { "editor.stickyScroll.enabled": false }`가 쓰이고, 다시 켜고 Apply를 누르면 그 값이 지워진다. Maximum number of lines:에 7을 넣고 Apply를 누르면 `editor.stickyScroll.maxLineCount`가 7이 된다. 첫 상자를 끄면 값 칸, Languages:, 언어 상자가 비활성이 되고 흐려지며, 다시 켜면 돌아온다. XHTML 상자는 비활성이다.
- Code Completion Popup과 Inline은 두 모드 모두 원본 줄 가운데와 1.5px 안이다. Java Popup의 Only type-based completion 설명이 두 줄이고 그 아래 줄이 원본 자리에 있다. Database Popup의 구분선은 1208.4, 별칭 표는 1415.6–1565.6이다.
- Insert selected suggestion by pressing space, dot, or other context-dependent keys는 기본으로 꺼져 있다.
- Editor Tabs의 Enable preview tab 설명이 두 줄이고 Closing Policy가 87px 아래에 있다.
- 결함: 체크 상자를 눌렀다가 다시 눌러 처음 값으로 돌려도 Revert changes와 Apply가 켜진 채 남고, Apply를 누르면 처음 값을 설정에 그대로 쓴다. 원본은 처음 값으로 돌아오면 Apply가 꺼진다. 0.253.0에서 고친다.
- Revert changes가 나타나면 제목 줄이 1px 늘어나 페이지가 1px 내려간다(0.250.0부터 있는 차이).
