# Desktop 0.248.0 설정 트리의 프로젝트 표시

원본 DataGrip과 IntelliJ IDEA의 설정 창 트리에서 현재 프로젝트에만 적용되는 페이지 줄 오른쪽 끝에 붙는 표시를 옮겼다. 표시가 있는 페이지는 제목 뒤에도 같은 표시가 있다. 0.247.0 설치본에서 찾은 숫자 칸 잘림과 목록 화살표도 고쳤다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3을 숨은 데스크톱에서 관찰 에이전트로 보았다. 설정 창은 Escape로 닫았고 Apply나 OK는 누르지 않았다.

- 설정 창을 새로 열고 모든 묶음을 화살표 클릭으로 펼쳤다. 화살표 클릭은 줄을 고르지 않아 어떤 페이지도 열리지 않는다. 트리를 한 화면씩 내리며 찍고(`orig-dg/settings-tree-fresh-*-0248.png`, `orig-idea/settings-tree-fresh-*-0248.png`), 각 줄 오른쪽 끝에 표시가 그려졌는지 픽셀로 읽었다(`tools/tree-marks.cjs`). DataGrip은 174줄 중 39줄, IntelliJ IDEA는 254줄 중 100줄에 표시가 있다(`settings-tree-mark-paths-0248.json`).
- 같은 트리를 맨 위부터 아래 화살표로 한 줄씩 골라 모든 페이지를 연 뒤 다시 찍었다(`orig-dg/settings-tree-marks-*-0248.png`, `orig-idea/settings-tree-visited-*-0248.png`). 그러면 Editor › General › Auto Import, Editor › File and Code Templates, Editor › Inlay Hints, Markdown 줄의 표시가 사라진다. IntelliJ IDEA는 Tools › Shared Indexes도 사라진다. 설정 창을 다시 열면 표시가 돌아온다.
- 표시가 있는 페이지는 제목 뒤 약 14px에 같은 표시가 있고, 마우스를 올리면 "Settings marked with this icon are only applied to the current project. Non-marked settings are applied to all projects."라는 툴팁이 나온다(`orig-dg/settings-file-encodings-0248.json`의 tip).
- 트리 줄의 표시는 트리 오른쪽 끝에서 약 9px 안쪽에 있다.
- 설정 페이지의 숫자 칸은 위아래 단추가 없는 글 칸이다(`orig-dg/settings-code-editing-0247.json`의 JBTextField). Editor › Appearance의 Levels to highlight와 Opacity만 위아래 단추가 있는 칸이다(`orig-dg/settings-editor-appearance-0229.json`의 JBIntSpinner, JSpinner).
- 목록은 꺼져 있어도 오른쪽 끝에 아래 화살표 단추가 있다(`orig-dg/settings-code-editing-0247.png`의 The 'Next Error' action goes through:).

## 0.247.0까지

Rocketbrain 설정 창 트리와 페이지 제목에는 프로젝트 표시가 없었다. 0.247.0 설치본에서는 Autoreparse delay와 Tooltip delay의 50px 칸에 300, 500이 30(, 50(처럼 잘려 보였다. Chromium 숫자 칸이 위아래 단추 자리를 남기기 때문이다. 설정 창의 목록에는 화살표가 없었다.

## 바꾼 것

- 두 모드 설정 창 트리에서 원본이 표시하는 줄 오른쪽 끝에 같은 자리의 표시가 있다. 지금 Rocketbrain 트리에서는 DataGrip 모드의 System Settings, File Colors, Scopes, Inlay Hints, Version Control, Directory Mappings, Git, Actions on Save와 IntelliJ IDEA 모드의 System Settings, Version Control, Directory Mappings, Git, GitHub, Build Tools, Maven, Importing, Runner, Gradle, Actions on Save가 표시를 받는다.
- 표시가 있는 페이지를 열면 제목 뒤에 표시가 있고 원본 툴팁이 나온다. 화면 읽기 프로그램에는 제목 뒤 표시만 툴팁 글로 읽힌다.
- 원본처럼 Inlay Hints, Auto Import, File and Code Templates, Markdown, Shared Indexes 줄은 그 페이지를 한 번 열면 그 설정 창이 닫힐 때까지 표시가 없다.
- 설정 페이지 숫자 칸에서 위아래 단추와 그 자리를 뺐다. 50px 칸에도 세 자리 숫자가 다 보인다. 원본에서 위아래 단추가 있는 Levels to highlight와 Opacity는 단추를 남겼다.
- 설정 창의 목록 오른쪽 끝에 아래 화살표가 있다. 꺼진 목록에도 있다.

## 시험

- `test/desktop-workbench-settings-marks.test.js`: 두 모드에서 표시가 붙는 줄과 붙지 않는 줄, 표시가 줄 끝에 있고 읽히지 않는지, 표시가 있는 페이지 제목의 표시와 툴팁, Inlay Hints를 연 뒤 표시가 사라지고 설정 창을 다시 열면 돌아오는지 본다.
- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 트리 줄의 표시가 줄 오른쪽 끝 8px 안쪽에 있고 제목 뒤 표시가 14px 뒤에 있는지 본다. 50px 숫자 칸에 300과 500이 다 들어가고 같은 폭의 위아래 단추 칸에는 들어가지 않는지, 목록에 화살표가 있는지 본다. 고치기 전 CSS에서는 두 숫자 칸이 넘쳐 실패한다.
- `test/desktop-workbench-settings-form.test.js`: 두 모드의 Editor › Appearance에서 Levels to highlight와 Opacity만 위아래 단추 칸이다.

## 남은 차이

- 표시 그림은 Code OSS의 창 아이콘이라 원본 그림과 다르다. 목록 화살표는 테마와 상관없이 회색이다.
- 원본에서 트리 줄의 표시에 마우스를 올렸을 때의 동작은 기록하지 않았다.

## 설치본 결과

CI 49010389274가 만든 산출물 16632362978의 sha256(5915c5d5…05f8e)이 GitHub digest와 같았다. 격리 폴더 설치와 확인 스크립트가 0으로 끝났고 설치 파일 SHA256은 9fd827b2bf181b8d9a674594ecf00db2e54bebed7a7b1673e28870dc75c36f39, 제품 버전은 0.248.0, 확장 버전은 0.305.107이다.

설치본을 새 프로필로 띄워 Database 모드와 Java 모드에서 확인했다(`_local/qa-0165-claude/s97`).

- Database 모드에서 Ctrl+Alt+S로 설정 창을 열고 묶음을 펼치면 System Settings, File Colors, Scopes, Inlay Hints, Version Control, Directory Mappings, Git, Actions on Save 줄 오른쪽 끝에 표시가 있다. 다른 줄에는 없다.
- Version Control을 고르면 제목 14px 뒤에 표시가 있고 원본 툴팁 글이 붙어 있다.
- Inlay Hints를 고르면 제목 뒤 표시가 없고 트리의 Inlay Hints 표시도 사라진다. 다른 일곱 줄의 표시는 그대로다.
- Java 모드에서는 System Settings, Version Control, Directory Mappings, Git, GitHub, Build Tools, Maven, Importing, Runner, Gradle, Actions on Save 줄에 표시가 있다.
- Editor › Code Editing의 Autoreparse delay 300과 Tooltip delay 500이 50px 칸에 다 보이고, The 'Next Error' action goes through: 목록 오른쪽 끝에 화살표가 있다. Font 목록에도 화살표가 있다.
