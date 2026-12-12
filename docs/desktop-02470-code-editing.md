# Desktop 0.247.0 Editor › Code Editing

설정 창에 원본 DataGrip과 IntelliJ IDEA의 Editor › Code Editing 페이지를 옮겼다. 0.245.0 설치본에서 찾은 Font 페이지의 두 차이와 0.246.0 설치본에서 찾은 Editor › General 페이지의 배치 차이도 고쳤다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3을 숨은 데스크톱에서 관찰 에이전트로 보았다. 설정 창은 Escape로 닫았고 Apply나 OK는 누르지 않았다. 목록은 열지 않고 항목만 읽었다.

- 트리에서 Code Editing은 Editor 아래 General 다음, Font 앞에 있다.
- 페이지는 세로로 스크롤되며 맨 위와 200px 스크롤 위치에서 화면을 찍었다(`orig-dg/settings-code-editing-0247.png`, `-200-0247.png`, 같은 이름의 `orig-idea` 파일). 관찰 에이전트가 각 컨트롤의 켜짐과 값을 함께 적었다(같은 이름의 `.json`).
- 제목과 줄로 나뉜 다섯 부분이 있다.
  - Highlight on Caret Movement: Matched brace(켜짐), Current scope(꺼짐), Usages of element at caret(켜짐).
  - Quick Documentation: Show quick documentation on hover(켜짐).
  - Refactorings: Specify refactoring options: 아래 In the editor(고름)와 In modal dialogs 라디오 단추, Preselect current symbol name for Rename refactoring(켜짐), Show inline dialog for local variables(켜짐).
  - Error Highlighting: Error stripe mark min height: 2 pixels, Autoreparse delay: 300 milliseconds, The 'Next Error' action goes through: 목록(The problems with the highest priority, All problems 중 앞의 것, `orig-idea/settings-code-editing-next-error-0247.json`). IntelliJ IDEA에만 그 아래 Suppress with @SuppressWarnings(켜짐)가 있다.
  - Editor Tooltips: Tooltip delay: 500 milliseconds.

## 0.246.0까지

Editor › Code Editing 페이지가 없었다. Rocketbrain 편집기의 툴팁은 Code OSS 기본값대로 300ms 뒤에 나왔다.

0.245.0 설치본에서 두 차이를 찾았다.

- Font 목록을 키보드로 훑으며 고를 때 중간에 Courier New를 지나면 대체 글꼴에서 Courier New가 빠졌다.
- Typography Settings를 펴면 왼쪽 양식의 스크롤 막대가 두껍고 밝았고, 미리보기 가로 스크롤 막대 양 끝에 원본에 없는 화살표가 있었다.

0.246.0 설치본의 Editor › General에서 원본과 다른 배치를 찾았다(`docs/desktop-02460-editor-general.md`의 설치본 결과).

- Soft-wrap these files: 뒤에 있어야 할 파일 패턴 상자가 다음 줄에 있었다. 상자 아래 안내 글의 폭까지 더해져 줄이 넘쳤다.
- Scroll Offset 네 칸과 Caret Movement 두 목록이 이름 길이에 따라 들쭉날쭉했고 폭도 원본과 달랐다. Add additional indent:, Color scheme for copied fragment:, Remove trailing spaces on: 옆 목록의 폭과 간격도 달랐다.
- 꺼진 라디오 단추 두 개가 같은 회색 원으로 보여 고른 것을 알 수 없었다.

## 바꾼 것

- 두 모드 설정 창 트리의 원본 자리에 Code Editing이 있고, 페이지가 원본의 다섯 부분과 줄을 같은 순서로 보인다. IntelliJ IDEA 모드에만 Suppress with @SuppressWarnings 줄이 있다.
- Rocketbrain 동작이 있는 줄은 편집기 설정을 보이고 Apply로 저장한다.
  - Matched brace는 `editor.matchBrackets`다. 켜면 `always`, 끄면 `never`다.
  - Usages of element at caret은 `editor.occurrencesHighlight`다. 켜면 `singleFile`, 끄면 `off`다.
  - Show quick documentation on hover는 `editor.hover.enabled`다. 켜면 `on`, 끄면 `off`다.
  - Tooltip delay:는 `editor.hover.delay`다. Rocketbrain 기본값을 원본처럼 500ms로 바꿨다.
- Rocketbrain 동작이 없는 줄은 원본 값을 보이고 꺼져 있다. Current scope, Preselect current symbol name for Rename refactoring, Show inline dialog for local variables, Error stripe mark min height:, Autoreparse delay:, Suppress with @SuppressWarnings다.
- Specify refactoring options:는 Rocketbrain의 이름 바꾸기가 편집기 안에서 새 이름을 묻기 때문에 In the editor로 꺼져 있다. The 'Next Error' action goes through:는 Rocketbrain의 F2가 파일의 모든 문제를 차례로 가기 때문에 All problems로 꺼져 있다.
- 설정 이름으로 설정을 열면 그 줄에 포커스가 간다.
- Editor › General의 파일 패턴 상자가 원본처럼 Soft-wrap these files: 바로 뒤에 있고 안내 글은 상자 아래에 있다. Remove trailing spaces on: 옆 목록도 체크 상자 이름 바로 뒤에 있다.
- Scroll Offset 네 칸은 가장 긴 이름 뒤 한 열에 72px 폭으로 서고, Caret Movement 두 목록도 한 열에 374px 폭으로 선다. Add additional indent: 칸은 49px, Color scheme for copied fragment: 목록은 185px, Remove trailing spaces on: 옆 목록은 128px이다. Code Editing의 세 칸은 50px, Next Error 목록은 258px이다. 모두 원본 기록의 폭이다.
- 꺼진 라디오 단추도 고른 것에 회색 점이 있다.
- Font 목록에서 글꼴을 고르면 `editor.fontFamily`의 첫 글꼴만 바뀌고 뒤의 대체 글꼴은 그대로 남는다.
- Font 양식과 미리보기, SQL Code Style 미리보기의 스크롤 막대가 원본처럼 얇고 흐리며 화살표가 없다.

## 시험

- `test/desktop-workbench-code-editing.test.js`: 두 모드의 부분 제목과 줄 순서, 트리에서 General 다음 자리, 각 줄의 켜짐·값·꺼짐과 단위 글, Next Error 목록 항목, 네 설정의 저장과 Apply, 설정 이름으로 열 때의 포커스를 본다.
- `test/desktop-workbench-font.test.js`: Courier New를 거쳐 다른 글꼴을 골라도 Courier New가 대체 글꼴로 남는다. 고치기 전 코드에서는 실패한다.
- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 Font 양식과 미리보기, SQL 미리보기의 스크롤 막대 두께가 8px다. 고치기 전 CSS에서는 15px과 10px로 실패한다.
- `test/desktop-extension-profile.test.js`, `test/desktop-settings-catalog.test.js`: 툴팁 지연 기본값과 트리 순서.
- `test/desktop-workbench-editor-general.test.js`: 두 모드에서 칸과 목록의 폭, Scroll Offset과 Caret Movement가 각각 한 열 묶음에 있는지, 패턴 상자와 끝 공백 목록의 좁은 간격.
- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 패턴 상자가 체크 상자 이름 6px 뒤 같은 높이에 있고 안내 글이 상자 글자와 같은 자리에서 시작하는지, Scroll Offset 네 칸과 Caret Movement 두 목록이 각각 한 열에 서는지, 꺼진 라디오 단추 중 고른 것에만 점이 있는지 본다. 0.246.0의 CSS에서는 실패한다.

## 남은 차이

- Current scope 강조, 오류 표시 막대 높이, 다시 분석하는 지연 시간은 Code OSS 동작 그대로다.
- 이름 바꾸기는 늘 편집기 안에서 묻는다. 대화 상자로 묻는 방식은 없다.
- F2는 우선순위와 상관없이 파일의 모든 문제를 차례로 간다.
- Tooltip delay는 문서 툴팁과 문제 툴팁에 함께 쓰인다.
- Appearance의 Use custom font:와 System Settings의 Save files if the IDE is idle for 뒤 값도 원본에서는 체크 상자 바로 뒤에 있지만 아직 16px 떨어져 있다. Data Editor and Viewer의 Limit page size to: 칸은 원본에서 아래 줄 칸과 한 열에 선다.

## 설치본 결과

CI 49006302360이 만든 산출물 16631560673의 sha256(0f53fbfa…7903)이 GitHub digest와 같았다. 격리 폴더 설치와 확인 스크립트가 0으로 끝났고 설치 파일 SHA256은 58592722e464ecc869612ec521c697fcd661657cd56d9fb70abd2ca2982763be, 제품 버전은 0.247.0, 확장 버전은 0.305.106이다.

설치본을 새 프로필로 띄워 Database 모드와 Java 모드에서 확인했다(`_local/qa-0165-claude/s96`).

- Ctrl+Alt+S, Editor, Code Editing 순으로 열면 트리에서 General 다음 자리에 Code Editing이 있고 페이지 제목이 Editor › Code Editing이다. 다섯 부분 제목과 줄이 원본 순서로 있고 Tooltip delay 기본값은 500이다.
- Matched brace, Usages of element at caret, Show quick documentation on hover를 끄고 Tooltip delay에 800을 넣은 뒤 Apply를 누르자 사용자 설정에 `editor.matchBrackets: "never"`, `editor.occurrencesHighlight: "off"`, `editor.hover.enabled: "off"`, `editor.hover.delay: 800`이 저장됐다.
- Java 모드로 바꾸면 Suppress with @SuppressWarnings 줄이 더 있고 저장한 값이 그대로 보인다.
- Editor › General에서 Scroll Offset 네 칸은 72px 폭으로 한 열에, Caret Movement 두 목록은 374px 폭으로 한 열에 선다. 패턴 상자는 402px, 복사 색 구성 목록은 185px, 끝 공백 목록은 128px 폭이고 패턴 상자와 끝 공백 목록은 체크 상자 이름 6px 뒤 같은 줄에 있다. 꺼진 라디오 단추 중 고른 것은 가운데 점이 보인다.
- Font 목록에 초점을 두고 아래 화살표로 Courier New를 지나 DotumChe까지 간 뒤 Apply를 누르자 `editor.fontFamily`가 `DotumChe, 'Courier New', monospace`로 저장됐다. 미리보기 아래 스크롤 막대는 얇다.

원본과 다른 점을 찾았다. 0.248.0에서 고친다.

- Autoreparse delay와 Tooltip delay 칸의 숫자가 300이 아니라 30(처럼 잘린다. 50px 칸 안에 Chromium 숫자 칸의 위아래 단추 자리가 남기 때문이다. 원본 칸은 위아래 단추가 없는 글 칸이다.
- 설정 창의 목록에 원본 콤보 상자 오른쪽의 아래 화살표가 없다.
