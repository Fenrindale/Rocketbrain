# Desktop 0.243.0 Editor › Code Style과 Other File Types

설정 창의 Editor › Code Style 페이지를 원본 DataGrip과 IntelliJ IDEA의 페이지로 바꿨다. Rocketbrain이 만든 Tab size, Use spaces instead of tabs, Format on save 줄은 없앴다. 들여쓰기 설정은 원본처럼 Code Style 아래 새 Other File Types 페이지에 있다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3을 숨은 데스크톱에서 관찰 에이전트로 보았다. 설정 창은 Escape로 닫았고 Apply나 OK는 누르지 않았다.

- 관찰 에이전트에 탭 고르기(`/tab`)와 콤보 목록 읽기(`/combo`)를 더했다. 콤보는 목록을 열지 않고 항목만 읽는다.
- Editor › Code Style 페이지 위쪽은 Scheme 콤보(Project, Default 가운데 Default, 옆에 흐린 "IDE")와 톱니 단추, 경고 아이콘과 "Settings may be overridden by Indents Detection", "Disable" 링크다. SQL General 페이지와 달리 "Set from…"이 없다. 그 아래 General과 Formatter 탭이 있다(`orig-dg/settings-code-style-general-0243.png`, `orig-idea/settings-code-style-general-0243.png`).
- General 탭은 차례로 아래와 같다.
  - Line separator 콤보: System-Dependent, Unix and macOS (\n), Windows (\r\n), Classic Mac OS (\r). 아래에 "Applied to new files".
  - Hard wrap at 120 columns, 옆에 꺼진 Wrap on typing 체크 상자.
  - Visual guides 빈 칸(흐린 "Optional") columns, 아래에 "Specify one guide (80) or several (80, 120)".
  - 켜진 "Detect and use existing file indents for editing".
  - IntelliJ IDEA에만 켜진 "Enable EditorConfig support"와 그 아래 "EditorConfig may override the IDE code style settings".
- Formatter 탭은 "Do not format:" 칸(오른쪽 끝에 Expand 단추)과 아래 "Specify file name patterns and directories with a glob pattern ↗", 켜진 "Turn formatter on/off with markers in code comments", 그 아래 Off: @formatter:off와 On: @formatter:on 칸, 꺼진 "Enable regular expressions in formatter markers"다(`settings-code-style-formatter-0243.png`). 두 원본이 같다.
- Editor › Code Style › Other File Types는 같은 Scheme 줄과 경고 아래 "Text files and unsupported file types:", Use tab character(꺼짐), 들여 쓴 Smart tabs(흐림), Tab size 4, Indent 4다(`settings-code-style-other-0243.png`). DataGrip에서는 Code Style 아래 마지막 줄이다.
- 페이지를 열 때 트리의 Code Style 줄은 접힌 채 골라진다.
- 줄 위치는 관찰 에이전트의 좌표로 쟀다. Scheme 글자에서 줄 이름은 4px, 칸은 88px(Formatter는 91px), 체크 상자 글자는 28px에서 시작한다.

## 0.242.0까지

Editor › Code Style 페이지는 Rocketbrain이 만든 페이지였고 Tab size, Use spaces instead of tabs, Format on save 세 줄이 있었다. Scheme, 탭, Other File Types는 없었다.

## 바꾼 것

- 두 모드에서 Editor › Code Style은 위에 적은 원본 순서대로 Scheme, Show Scheme Actions, Indents Detection 경고, General과 Formatter 탭이다. Scheme 줄과 경고는 SQL General 페이지와 같은 코드다.
- General 탭에서 동작이 있는 줄은 편집기 설정에 이어진다. 고친 값은 Apply로 저장되고 Revert changes와 트리의 변경 표시가 다른 페이지와 같이 동작한다.
  - Line separator는 `files.eol`(auto, \n, \r\n)이다. Classic Mac OS는 Rocketbrain에 없어 고를 수 없다.
  - Hard wrap at은 `editor.wordWrapColumn`이고, 그 열에 원본처럼 세로선을 긋는다. 기본값은 원본과 같은 120이다.
  - Visual guides는 쉼표나 공백으로 나눈 열 번호다. 세로선은 `editor.rulers`에 Hard wrap 열 다음으로 들어간다. 숫자가 아닌 값은 칸에 빨간 테두리가 생기고 저장되지 않는다.
  - Detect and use existing file indents for editing은 `editor.detectIndentation`이다.
- Wrap on typing과 IntelliJ IDEA의 Enable EditorConfig support는 원본 값을 보이고 꺼져 있다. Rocketbrain의 Java 포맷터는 늘 .editorconfig를 읽는다.
- Formatter 탭의 칸은 모두 원본 값을 보이고 꺼져 있다. 탭을 누르면 그 탭에 포커스가 간다.
- Other File Types 페이지의 Use tab character는 `editor.insertSpaces`의 반대, Tab size는 `editor.tabSize`, Indent는 `editor.indentSize`다. Smart tabs는 꺼져 있다.
- Indents Detection의 Disable은 원본처럼 Apply 없이 바로 감지를 끄고, 페이지의 Detect 줄도 꺼진 채로 다시 그린다.
- Scheme 이름 "Default"는 SQL 키워드 대소문자, 들여쓰기 감지, 줄 끝, Hard wrap, Visual guides, 탭과 들여쓰기 가운데 하나라도 기본값과 다르면 링크 색이다. 원본처럼 Code Style 페이지들이 한 Scheme을 같이 쓴다.
- 설정 이름으로 설정을 열면 그 줄에 포커스가 간다. 예를 들어 `editor.tabSize`는 Other File Types의 Tab size로 연다.
- 코드는 `desktop/workbench/rocketbrainCodeStylePage.ts`에 있다.

0.242.0 설치본에서 찾은 SQL General의 문제 두 가지도 고쳤다.

- Keywords 값 칸을 마우스로 누르면 표가 다시 그려져 목록이 닫혔다. 이제 그 칸을 누르면 줄만 골라진 것으로 표시하고 표를 다시 그리지 않는다. 줄의 다른 곳을 누르면 전처럼 그 줄을 고르고 포커스를 옮긴다.
- 미리보기 스크롤 막대를 원본처럼 얇고 어두운 막대로 그린다.

## 시험

- `test/desktop-workbench-code-style.test.js`: 페이지 구성, 선택지와 기본값, IntelliJ IDEA의 EditorConfig 줄, 줄마다의 저장과 잘못된 값, Revert changes, Disable의 바로 적용, Formatter 탭, Other File Types의 저장과 트리 위치, 설정 이름으로 열 때의 포커스를 본다.
- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 General과 Other File Types의 줄 위치를 원본 좌표와 비교한다.
- `test/desktop-settings-catalog.test.js`: 두 모드의 트리 순서에 Other File Types가 들어간다.
- `test/desktop-workbench-sql-code-style.test.js`: Keywords 칸을 눌러도 표가 다시 그려지지 않고 줄이 골라진다.
- `test/desktop-workbench.test.js`: 기본값에 `editor.wordWrapColumn` 120과 `editor.rulers` [120]이 들어간다.

## 남은 차이

- Other File Types의 값은 Rocketbrain에서 모든 파일에 적용된다. 원본은 자체 Code Style이 없는 파일에만 적용한다.
- Code Style 아래 언어 페이지는 Database 모드의 SQL General 하나뿐이다. 원본 DataGrip의 HTML, JSON, Markdown, Mermaid, XML, YAML 페이지와 SQL 방언 페이지, IntelliJ IDEA의 Java를 비롯한 언어 페이지가 없다.
- Format on save는 원본처럼 Tools › Actions on Save로 옮겨야 하는데 그 페이지가 아직 없다. 저장된 값은 그대로 쓴다.
- Formatter 탭의 "glob pattern ↗"는 링크가 아닌 글자다.
- Scheme 콤보와 톱니 메뉴, Wrap on typing, Do not format, 포매터 표식은 동작이 없다.

## 설치본 결과

GitHub Actions 빌드 48989169482(커밋 a20af11d)의 설치본 0.243.0(확장 0.305.102)을 새 프로필로 열어 Database 모드와 Java 모드에서 확인했다. 설치 파일 SHA-256은 adca25b30836f692c3bd7fa5d89e52b8ac902c5d8d8132f017465a02367be94e이다. 첫 번째 빌드는 의존 도구 내려받기가 GitHub API 403으로 실패해 같은 커밋으로 다시 돌렸다.

- Editor › Code Style이 Scheme, Indents Detection 경고, General과 Formatter 탭으로 열렸다. Scheme 라벨 기준 위치는 Line separator 88,135, 안내 글 88,163, Hard wrap at 88,197, columns 292,197, Visual guides 88,237, Detect 0,300으로 브라우저 시험과 1~2px 안에서 같았다.
- "Line separator:" 라벨이 설치본 글꼴에서 84.4px로 칸 폭 84px를 넘어 두 줄로 꺾였다. 원본은 한 줄이다. 다음 판에서 고친다.
- Line separator를 마우스로 열고 아래 화살표와 Enter로 Unix and macOS를 고르자 Scheme 이름과 트리 줄에 변경 표시가 생기고 Apply가 켜졌다. Hard wrap at에 110, Visual guides에 "80, 140"을 넣고 Detect를 끈 뒤 Apply를 누르자 사용자 설정에 `"files.eol": "\n"`, `"editor.wordWrapColumn": 110`, `"editor.rulers": [110, 80, 140]`, `"editor.detectIndentation": false`가 저장되고 경고 줄이 사라졌다.
- 그 뒤 good.json을 열자 편집기 눈금선이 80, 110, 140열에 그려졌다.
- Formatter 탭에는 Do not format 칸과 펼치기 단추, 안내 글, 표식 줄 세 개가 꺼진 채 있었다.
- Other File Types에서 Use tab character를 켜고 Tab size를 2로 바꾸자 Revert changes가 나왔고, 누르자 둘 다 돌아갔다. 다시 바꾸고 Apply를 누르자 `"editor.insertSpaces": false`, `"editor.tabSize": 2`가 저장됐다.
- SQL › General의 Keywords 값 칸을 마우스로 누르자 목록이 다시 그려지지 않고 그 줄이 골라졌다. 아래 화살표와 Enter로 To lower를 고르자 미리보기 키워드가 소문자가 되고 Apply가 켜졌다. 0.242.0의 문제가 풀렸다.
- SQL 미리보기의 가로 스크롤 막대가 얇고 어두운 막대로 그려졌다.
- Java 모드 Code Style의 General 탭 끝에 켜진 채 꺼진 Enable EditorConfig support와 안내 글이 있었다. Detect를 켜고 Apply한 뒤 경고 줄의 Disable을 누르자 `"editor.detectIndentation": false`가 바로 저장되고 경고 줄이 사라졌다.
