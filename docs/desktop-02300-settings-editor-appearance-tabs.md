# Desktop 0.230.0 Settings > Editor > General > Appearance와 Editor Tabs 페이지

0.230.0에서는 Settings > Editor > General 아래 Appearance와 Editor Tabs 페이지를 IntelliJ IDEA와 DataGrip 원본의 줄대로 바꿨다.

## Appearance

### 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 Settings에서 Editor > General > Appearance를 열어 위쪽과 아래쪽 화면, 구성요소를 기록했다(`orig-idea/settings-editor-appearance-0229.png`, `-2-0229.png`, `.json`, DataGrip은 `orig-dg/` 아래 같은 이름). IDEA에서는 두 목록을 키보드로 열어 선택지를 기록하고 바로 닫았다(`combo1-popup`, `combo2-popup`). 원본 설정은 바꾸지 않았다.

- Caret: Caret blinking (ms): [500], Use smooth caret blinking, Use block caret, Use full line height caret, Use smooth caret movement [Snappy / Gliding].
- Code Structure: Show hard wrap and visual guides (configured in Code Style options), Show line numbers: [Absolute / Relative / Hybrid], Show method separators(DataGrip은 Show lines between statements or functions), Show indent guides.
- Presentation: Highlight occurrences of selected text, Show whitespaces와 그 아래 Leading, Inner, Trailing, Selection, Render documentation comments(옆에 "Also in Reader mode"), Use editor font for inlay hints, Enable HTML/XML tag tree highlighting과 그 아래 Levels to highlight: 6, Opacity: 0.1, Show CSS color preview as background(IDEA만).
- Code Assistance: Show intention bulb, Show preview for intention actions when available, Show code lens on scrollbar hover.

### 0.229.0까지

Rocketbrain에는 Show line numbers 목록(Absolute, Relative, Off), Show indent guides, Highlight occurrences of selected text 세 줄과 Rocketbrain 안내문만 있었다.

### 바꾼 것

- 네 묶음과 줄 순서, 이름이 원본과 같다. Java 모드는 IDEA 이름, Database 모드는 DataGrip 이름과 줄을 쓴다. 한쪽 원본에만 있는 줄은 카탈로그에서 그 모드를 적어 두고, Settings 대화상자가 현재 모드의 줄만 그린다.
- 동작하는 줄:
  - Caret blinking (ms): Code OSS `editor.cursorBlinking`(blink / solid). 옆 500은 Code OSS의 깜빡임 간격이라 고정이다.
  - Use block caret: `editor.cursorStyle`(block / line).
  - Use smooth caret movement: `editor.cursorSmoothCaretAnimation`(on / off). 옆 목록(Snappy)은 고정이다.
  - Show line numbers: 체크 상자가 `editor.lineNumbers`를 켜고 끄고, 옆 목록이 Absolute(on)와 Relative(relative)를 고른다. 체크를 끄면 off가 되고, 다시 켜면 목록에 있는 방식으로 돌아온다. Hybrid는 비활성이다.
  - Show indent guides, Highlight occurrences of selected text: 이전과 같다.
  - Show whitespaces: `editor.renderWhitespace`(all / selection).
  - Show intention bulb: `editor.lightbulb.enabled`(onCode / off).
- 나머지 줄은 원본 값으로 비활성이다.

## Editor Tabs

### 원본 기록

두 원본의 Editor > General > Editor Tabs를 같은 방법으로 기록했다(`orig-idea/settings-editor-tabs-0229`, `orig-dg/settings-editor-tabs-0229`와 `-2`). 두 원본의 줄은 같고, DataGrip에만 맨 아래 Database 묶음(Always show qualified names for database objects in tab titles 끔, Shorten datasource and object names in tab titles 켬)이 있다.

### 바꾼 것

- Appearance 묶음에 Show file extension(켬), Show directory for non-unique file names(켬), Mark modified(끔), Show full path on mouse hover(켬)를 원본 자리에 넣었다. Code OSS 탭은 확장자와 같은 이름 파일의 폴더, 툴팁의 경로를 보인다. 이 줄들은 원본 값으로 비활성이다.
- Tab Order 묶음 맨 위에 Sort tabs alphabetically(끔, 비활성)를 넣었다.
- Database 모드에는 Database 묶음 두 줄을 원본 값으로 비활성으로 보인다.
- Rocketbrain 안내문을 지웠다.

## File Colors 탭 색

0.228.0 설치본에서 Apply 뒤 탭에 범위 색이 인라인으로 들어갔지만 화면에는 보이지 않았다. Code OSS 1.143의 `.modern-ui-tabs .part.editor .tabs-container > .tab` 규칙이 탭 배경을 `transparent !important`로 정한다. 이제 범위 색을 important로 넣는다. 다음 새로 고침이 색을 되돌릴 때 비교하는 값은 브라우저가 저장한 값(rgb())으로 적어 둔다.

## 시험

- `test/desktop-workbench-settings-form.test.js`: Appearance는 두 모드의 묶음 제목과 줄 이름 순서, 처음 값, 고정 줄, 목록 선택지(Snappy / Gliding, Absolute / Relative / Hybrid), "Also in Reader mode", 체크 상자를 바꿨을 때 쓰는 값, Show line numbers 체크와 목록이 함께 쓰는 값. Editor Tabs는 두 모드의 묶음 제목과 체크 상자 줄 순서, 고정 줄 값, DataGrip에만 있는 Database 묶음.
- `test/desktop-file-colors-settings.test.js`: Apply 뒤 탭 배경을 important로 넣는다.
- `test/desktop-workbench.test.js`: 기존 Editor Appearance 시험을 새 이름(Line numbering 목록)으로 고쳤다.

## 남은 차이

- Hybrid가 없다. Code OSS의 relative는 캐럿 줄에 실제 줄 번호를 보인다. 원본 Relative와 Hybrid 중 어느 쪽과 같은지는 원본에서 바꿔 보지 않아 확인하지 않았다.
- Show whitespaces를 끄면 Code OSS 기본값(선택한 곳의 공백만 보임)으로 돌아간다. 원본에서 공백이 선택 영역에 보이는지는 기록하지 않았다.
- Use smooth caret blinking, Use full line height caret, 구분선, 문서 주석 렌더링, 태그 트리 강조 등 Rocketbrain 동작이 없는 줄은 비활성이다.
- Editor Tabs의 Side tab width 줄은 원본에 없는 Rocketbrain 줄이다. 왼쪽과 오른쪽 탭 배치에 쓰여 이번에는 남겼다.
- Editor Tabs의 When tabs exceed the limit는 원본 기본값이 Close unused지만 Rocketbrain에는 Close unchanged만 있다. Tab limit 원본 값은 30이다.

## 설치본 결과

빌드 48945162692(커밋 4179772b)의 설치 파일을 격리 폴더에 깔아 확인했다. 설치 파일 SHA-256은 3e0d3fb7ee246510c78435914f5a6c649883915b91f7553d71b1ddd2ab150ec0다.

- Java 모드 Editor > General > Appearance: Caret, Code Structure, Presentation, Code Assistance 묶음과 27줄이 원본 순서다. 아래쪽의 Leading부터 Selection, Also in Reader mode, Levels to highlight와 Opacity 들여쓰기도 원본과 같다.
- Use block caret을 켜고 Show line numbers를 꺼서 Apply하자 settings.json에 `"editor.cursorStyle": "block"`, `"editor.lineNumbers": "off"`가 들어갔다. 다시 열면 Show line numbers는 꺼져 있고 옆 목록은 Absolute다. 그 자리를 눌러 Show line numbers를 켜고 Use block caret을 끈 뒤 OK를 누르자 `"on"`과 `"line"`이 되었다.
- Database 모드 Editor Tabs: Appearance, Tab Order, Opening Policy, Closing Policy, Database 묶음이고, 새 줄들이 원본 자리에 원본 값으로 비활성이다.
- File Colors에서 Files 범위를 넣고 OK를 누른 뒤 bad.json을 열자 탭의 계산된 배경이 rgb(184, 203, 232)가 되었지만 화면에는 보이지 않았다. Code OSS modern 탭은 안쪽 `.tab-fill` 요소가 탭을 칠한다. 0.232.0에서 색을 그 요소에 넣도록 고친다.
- 발견한 차이: Caret blinking (ms) 옆 칸이 50px라 500이 잘렸다(0.232.0에서 원본 너비 61px). 두 페이지 맨 위에 원본에 없는 "Settings for" 줄이 있다.
