# Desktop 0.246.0 Editor › General

설정 창의 Editor › General 페이지를 원본 DataGrip과 IntelliJ IDEA의 양식으로 바꿨다. 0.245.0까지 이 페이지에는 Rocketbrain이 만든 Soft wrap 줄 하나만 있었다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3을 숨은 데스크톱에서 관찰 에이전트로 보았다. 설정 창은 Escape로 닫았고 Apply나 OK는 누르지 않았다.

- 페이지는 세로로 스크롤되며 내용 높이는 1249px, 보이는 높이는 567px다. 맨 위, 420px, 840px 스크롤 위치에서 화면을 찍었다(`orig-dg/settings-editor-general-0-0245.png`, `-420-0245.png`, `-840-0245.png`, 같은 이름의 `orig-idea` 파일). 관찰 에이전트가 각 컨트롤의 켜짐과 값을 함께 적었다(`settings-editor-general-0245.json`).
- 제목과 줄로 나뉜 여덟 부분이 있다. Mouse Control, Soft Wraps, Virtual Space, Scroll Offset, Caret Movement, Scrolling, Rich-Text Copy, On Save 순서다.
- 두 제품의 양식은 같다. Caret Movement 두 목록의 값 뒤에 붙는 기본값 표시만 DataGrip은 "DataGrip default", IntelliJ IDEA는 "IDE default"다.

## 0.245.0까지

Editor › General에 Rocketbrain이 만든 Soft wrap 목록(`editor.wordWrap`) 하나만 있었다. 원본에는 없는 줄이다. 0.244.0까지 있던 Font size 칸은 0.245.0에서 Editor › Font로 옮겼다.

## 바꾼 것

- 두 모드 설정 창의 Editor › General이 원본의 여덟 부분과 스물두 줄을 같은 순서와 배치로 보인다. 한 줄에 놓이는 줄(Soft-wrap these files:와 패턴 칸, Allow caret placement:와 두 체크 상자, Remove trailing spaces on:과 줄 목록)도 원본처럼 한 줄에 있다.
- Rocketbrain 동작이 있는 줄은 편집기 설정을 보이고 Apply로 저장한다.
  - Change font size with Ctrl+Mouse Wheel in:은 `editor.mouseWheelZoom`이다.
  - Move code fragments with drag-and-drop은 `editor.dragAndDrop`이다. 원본의 "To copy, hold Ctrl while dragging" 안내처럼 Ctrl을 누르고 끌면 복사된다.
  - Use the original line's indent for wrapped fragments는 `editor.wrappingIndent`다. 켜면 `same`, 끄면 `none`이다.
  - Show virtual space at the bottom of the file은 `editor.scrollBeyondLastLine`이다.
  - Vertical scroll offset:은 캐럿 위아래에 남기는 줄 수인 `editor.cursorSurroundingLines`다.
  - Enable smooth scrolling은 `editor.smoothScrolling`, Copy (Ctrl+C) as rich text는 `editor.copyWithSyntaxHighlighting`이다.
  - On Save의 Remove trailing spaces on:, Remove trailing blank lines at the end of saved files, Ensure every saved file ends with a line break는 `files.trimTrailingWhitespace`, `files.trimFinalNewlines`, `files.insertFinalNewline`이다.
- Rocketbrain 편집기 기본값을 원본 기본값에 맞췄다. 파일 끝 뒤 빈 공간은 꺼지고(`editor.scrollBeyondLastLine: false`), 캐럿 위아래로 한 줄을 남기며(`editor.cursorSurroundingLines: 1`), 부드러운 스크롤이 켜진다(`editor.smoothScrolling: true`).
- Rocketbrain 동작이 없는 줄은 원본 값을 보이고 꺼져 있다. Soft-wrap these files:와 패턴, Add additional indent:, Only show soft-wrap indicators for the current line, Allow caret placement:의 두 체크 상자, Vertical scroll jump:, Horizontal scroll offset:, Horizontal scroll jump:, Caret Movement의 두 목록, Caret behavior:, Color scheme for copied fragment:, Keep trailing spaces on caret line이다.
- Ctrl+마우스 휠 글꼴 크기 아래 선택은 Code OSS가 모든 편집기의 크기를 함께 바꾸므로 All editors로 꺼져 있다. Remove trailing spaces on: 옆 목록은 Code OSS가 모든 줄의 끝 공백을 지우므로 All lines로 꺼져 있다.
- Rocketbrain이 만든 Soft wrap 줄을 뺐다. 편집기의 줄 바꿈은 원본처럼 View › Active Editor › Soft-Wrap으로 켜고 끈다.
- 설정 이름으로 설정을 열면 그 줄에 포커스가 간다.

## 시험

- `test/desktop-workbench-editor-general.test.js`: 여덟 부분 제목과 스물두 줄의 순서, 한 줄에 놓이는 줄, 각 줄의 켜짐·값·꺼짐, 안내 글, IntelliJ IDEA 모드의 Caret Movement 값, 열 개 설정의 저장과 Apply, 설정 이름으로 열 때의 포커스를 본다.
- `test/desktop-extension-profile.test.js`: 원본에 맞춘 세 편집기 기본값.
- `test/desktop-workbench.test.js`: 설정 창을 여러 경로로 여는 시험이 Soft wrap 대신 Ensure every saved file ends with a line break 줄로 저장을 확인한다.

## 남은 차이

- Soft-wrap these files:의 파일 패턴별 줄 바꿈은 없다. Code OSS 기본값대로 Markdown 파일만 줄을 바꿔 보인다.
- Code OSS의 줄 바꿈 들여쓰기는 원래 줄과 같거나 한두 단계 더 들여쓰는 것만 있어 Add additional indent:의 글자 수는 정할 수 없다. 줄 바꿈 표시는 그리지 않는다.
- 줄 끝 뒤나 탭 안의 캐럿 놓기, 세로 스크롤 점프, 가로 스크롤 여백과 점프, 단어와 줄 바꿈 캐럿 이동 방식, 스크롤할 때 캐럿 동작은 Code OSS 동작 그대로다.
- 원본은 바뀐 줄의 끝 공백만 지우지만 Rocketbrain은 모든 줄의 끝 공백을 지운다. 그래서 원본처럼 기본값으로 켜 두지 않았다. Code OSS는 자동 저장 때만 캐럿 줄의 끝 공백을 남긴다.
- 복사한 글은 지금 테마 색으로 복사된다.
- Caret Movement 목록 값의 "DataGrip default"와 "IDE default"는 원본처럼 흐린 글자가 아니라 괄호 안에 있다.

## 설치본 결과

CI 49000240229가 만든 산출물 16628033953의 sha256(d3b59a00…0dc5)이 GitHub digest와 같았다. 격리 폴더 설치와 확인 스크립트가 0으로 끝났고 설치 파일 SHA256은 d7058ebd04f57ba681afc187d7938cda64201d36c14d016206dede2969f28dfe다.

설치본을 새 프로필로 띄워 Database 모드에서 확인했다(`_local/qa-0165-claude/s94`).

- Ctrl+Alt+S, Editor, General 순으로 열면 페이지 제목이 Editor › General이고 여덟 부분 제목과 스물일곱 개 컨트롤이 원본 순서로 있다. 파일 패턴 상자는 402px 폭이고 아래에 안내 글이 있다. 원본 값으로 꺼진 줄은 모두 꺼져 있다(`shots/s94-general.png`, `-420.png`, `-840.png`).
- Remove trailing spaces on:과 Ensure every saved file ends with a line break를 켜고 Apply를 누르자 사용자 settings.json에 `files.trimTrailingWhitespace: true`와 `files.insertFinalNewline: true`가 저장됐다. 끝 공백이 있고 마지막 줄바꿈이 없는 글 파일을 고쳐 Ctrl+S로 저장하자 파일이 `xalpha\nbeta\n`이 됐다.
- 편집기 설정은 `editor.scrollBeyondLastLine: false`, `editor.cursorSurroundingLines: 1`, `editor.smoothScrolling: true`로 읽혔다. 101줄 파일에서 Ctrl+End를 누르면 101번째 줄 아래가 편집기 아래 끝(720px)과 맞고 그 뒤 빈 공간이 없다. 세로 스크롤 막대는 한 번에 뛰지 않고 약 120ms 동안 여러 단계로 내려갔다.
- Java 모드로 바꾸면 Caret Movement 두 목록 값 끝이 (IDE default)다.
- 시험 도구는 명령마다 화면을 1400x850으로 맞추고 명령이 끝나면 원래 창 크기로 돌아간다. 그 사이 편집기가 커지면 스크롤 위치가 줄어 Ctrl+End 뒤 마지막 세 줄이 가려진 것처럼 보였다. 키 입력과 측정을 한 연결 안에서 하면 마지막 줄까지 보인다.

원본과 다른 점을 찾았다. 0.247.0에서 고친다.

- 원본은 Soft-wrap these files: 체크 상자 바로 뒤에 파일 패턴 상자가 있지만 Rocketbrain은 다음 줄에 있다.
- 원본은 Scroll Offset 네 칸이 72px 폭으로 한 열에 서고, Caret Movement 두 목록도 374px 폭으로 한 열에 선다. Rocketbrain은 칸과 목록이 이름 길이에 따라 들쭉날쭉하고 폭도 90px, 165px, 336px, 365px로 다르다. Add additional indent: 칸(원본 49px)과 Color scheme for copied fragment: 목록(원본 185px)의 폭도 다르다.
- 원본은 Remove trailing spaces on: 뒤 3px에 목록이 있지만 Rocketbrain은 약 16px 떨어져 있다.
- 꺼진 라디오 단추에서 고른 것이 보이지 않는다. Change the font size in과 Caret behavior:의 두 단추가 같은 회색 원으로 보인다.
