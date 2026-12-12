# Desktop 0.241.0 설정 트리 접기와 펼치기, 마지막 페이지로 열기, 창 제목의 프로젝트 이름

설정 창 왼쪽 트리를 원본처럼 접고 펼친다. 묶음 줄을 고르면 그 묶음의 하위 페이지 링크가 있는 페이지가 열린다. 설정 창은 마지막으로 본 페이지로 열리고, 창 제목에는 열린 프로젝트 이름이 붙는다.

## 원본 기록

DataGrip 2026.3을 숨은 데스크톱에서 관찰 에이전트로 보았다. 설정 창은 Escape로 닫았고 값은 바꾸지 않았다.

- 설정을 열면 포커스는 트리에 있고, 마지막으로 본 페이지가 선택돼 있다. Advanced Settings를 본 뒤 다시 열자 Advanced Settings로 열렸다(`orig-dg/settings-reopen-last-0240.png`). 앞선 관찰에서는 DataGrip을 다시 시작한 뒤에도 마지막 페이지로 열렸다.
- 창 머리글은 "Settings – grid-observe"다. 접근성 이름은 "Settings"이고 머리글 글자에 프로젝트 이름이 붙는다(`orig-dg/settings-revert-before-0239.json`).
- 트리 맨 위 줄은 Database, Appearance & Behavior, Keymap, Editor, Plugins, Version Control, Languages, AI, Tools, Backup and Sync, Advanced Settings다. 맨 위 줄은 굵은 글자이고, 하위 줄이 있는 줄 앞에 화살표가 있다. 줄 높이는 25px, 맨 위 줄의 화살표 가운데는 트리 왼쪽에서 20px, 이름은 34px이고 한 단계마다 16px 들어간다. 선택한 줄은 트리 폭 전체가 칠해진다(`orig-dg/settings-tree-group-expanded-0241.png`).
- 묶음 줄(Database, Appearance & Behavior, Editor)을 고르면 오른쪽에 묶음 이름, 한두 줄 설명, 하위 페이지 링크 목록이 나온다. 고르기만 해서는 펼쳐지지 않는다(`settings-tree-group-database-0241.png`, `-appearance-0241.png`, `-editor-0241.png`).
- 오른쪽 화살표는 접힌 묶음을 펼치고, 왼쪽 화살표는 펼친 묶음을 접는다. 위아래 화살표로 줄을 옮기면 바로 그 페이지가 열린다.
- Editor 묶음 페이지에서 TODO 링크를 누르자 Editor가 펼쳐지고 TODO가 선택됐으며 포커스가 트리로 갔다(`settings-tree-link-todo-0241.png`).
- TODO를 고른 채 닫았다 열자 Editor만 펼쳐진 채 TODO가 선택돼 있었다(`settings-tree-reopen-todo-0241.png`). Editor를 펼쳐 둔 채 Version Control로 옮기고 닫았다 열자 Editor는 접혀 있었다. 다시 열 때는 선택한 줄까지의 경로만 펼쳐진다(`settings-tree-reopen-vcs-0241.png`).

## 0.240.0까지

트리는 묶음 제목 아래 페이지를 모두 늘어놓은 목록이었다. 접고 펼 수 없었고, 묶음 제목은 고를 수 없었으며, Keymap 같은 맨 위 줄이 앞 묶음 아래에 들여 써 보였다. 설정 창은 늘 첫 페이지(Database 모드는 Query Execution)로 열렸고 포커스는 검색 칸에 있었다. 창 제목은 "Settings"였고, 콘솔에서 Query Execution 설정을 열 때만 "Settings – default"였다.

## 바꾼 것

- 트리는 원본처럼 묶음을 접고 펼친다. 화살표를 누르거나 오른쪽, 왼쪽 화살표 키로 접고 편다. 펼친 묶음에서 오른쪽 화살표는 첫 하위 줄로, 하위 줄에서 왼쪽 화살표는 부모 줄로 간다. 위, 아래, Home, End로 줄을 옮기면 그 페이지가 열린다. 선택한 줄이 든 묶음을 접으면 묶음 줄이 선택된다.
- 묶음 줄을 고르면 묶음 이름, 짧은 설명(Rocketbrain이 쓴 글), 하위 페이지 링크가 나온다. 링크를 누르면 그 줄이 선택되고 묶음이 펼쳐지며 포커스가 트리로 간다.
- 맨 위 줄은 굵은 글자이고 Keymap, Plugins, Advanced Settings는 맨 위 줄로 보인다. 줄 높이와 들여쓰기는 위에 적은 원본 값과 같다.
- 설정 창은 마지막으로 본 줄(묶음 줄 포함)로 열리고 그 줄까지의 경로만 펼쳐진다. Cancel이나 Escape로 닫아도 기억하고, 앱을 다시 시작해도 남는다. 특정 페이지를 열라는 요청(콘솔의 Query Execution 설정, 설정 이름으로 열기)은 그 페이지가 먼저다. 기억한 줄이 지금 모드에 없으면 첫 페이지로 연다.
- 설정 창을 열면 포커스가 트리의 선택된 줄에 있다.
- 검색 칸에 글이 있으면 맞는 줄을 모두 펼쳐 보인다.
- 창 제목은 "Settings – <프로젝트 이름>"이다. 폴더가 열려 있으면 폴더 이름이고, Database 모드에서 폴더 없이 첫 실행을 마쳤으면 DataGrip처럼 "default"다. 프로젝트가 없을 때(IntelliJ IDEA 시작 화면에 해당)는 "Settings"다. Settings for New Projects는 그대로다.
- 트리 코드는 `desktop/workbench/rocketbrainSettingsTree.ts`, Quick Lists 페이지 코드는 `desktop/workbench/rocketbrainQuickListsPage.ts`로 옮겼다. Quick Lists 동작은 같다. `rocketbrainTitlebar.ts`가 감사 한도(1,179,648바이트)에 가까워 코드를 나눴다.

## 시험

- `test/desktop-workbench-settings-tree.test.js`: 열 때 경로만 펼쳐지고 포커스가 선택 줄에 있는 것, 화살표 키 동작, 묶음 페이지의 링크 목록과 링크 동작, 화살표로 접고 펴기, 다시 열 때 선택 줄(묶음 줄 포함)과 접힌 상태, 검색 중 펼쳐 보이기를 본다.
- `test/desktop-workbench-settings-reopen.test.js`: Cancel 뒤와 새 창에서 마지막 페이지로 열리는 것, 페이지를 정해 열면 그 페이지인 것, 제목이 "Settings – demo", "Settings – default", "Settings"인 것을 본다.
- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 줄 높이 25px, 화살표 가운데 20px과 36px, 이름 34px과 50px, 맨 위 줄 굵기를 잰다.
- `test/desktop-workbench-settings-frame.test.js`: Back 시험이 접힌 묶음 안의 Quick Lists 대신 맨 위 줄 Plugins를 고른다.
- `test/verify-source-contributions.test.cjs`: 두 새 모듈이 Code OSS 소스에 들어가는 파일 목록에 있다.

## 남은 차이

- 원본 트리에는 Rocketbrain에 없는 줄(Accessibility, Font, Languages, AI, Tools, Backup and Sync 등)이 있다. Rocketbrain은 가진 페이지만 보인다.
- 원본은 프로젝트 설정 줄 오른쪽에 작은 표시(Version Control, Database Explorer 등)가 있고, Plugins 옆에 업데이트 수가 있다. Rocketbrain에는 없다.
- 원본 묶음 페이지의 설명 글은 원본과 다르다.
- 원본이 마지막 페이지를 프로젝트마다 기억하는지 앱 전체로 기억하는지는 확인하지 않았다. Rocketbrain은 앱 전체로 기억한다.
- 마우스로 화살표를 누르거나 줄을 두 번 눌렀을 때의 원본 동작은 관찰 도구로 누를 수 없어 기록하지 않았다. Rocketbrain에서는 화살표가 접고 펴고, 줄을 누르면 고르기만 한다.

## 설치본 결과

GitHub Actions 빌드 48981715052(커밋 208f4c93)의 설치본 0.241.0(확장 0.305.100)을 새 프로필로 열어 Database 모드에서 확인했다. 설치 파일 SHA-256은 b46fa1625455aeea17f9dd5d0a9bc61e414d8af8f44571d1fde0213c3f5d5e33이다.

- problems-probe-0221 폴더를 연 채 Ctrl+Alt+S를 누르자 창 제목이 "Settings – problems-probe-0221"이고, Database 묶음만 펼쳐져 Query Execution이 선택되어 있었으며 포커스가 그 줄에 있었다.
- 맨 위 줄(Database, Appearance & Behavior, Keymap, Editor, Plugins, Version Control, Advanced Settings)은 굵게, 하위 줄은 보통 굵기로 보였다. 줄 높이는 25px이고, 트리 왼쪽에서 화살표 가운데가 20px과 36px, 이름 시작이 34px과 50px로 원본 값과 같았다.
- Query Execution에서 오른쪽 화살표는 묶음을 펼쳤고(Output and Results, User Parameters가 보임), 다시 누르자 Output and Results로 갔다. 왼쪽 화살표는 Query Execution으로 돌아갔고, 다시 누르자 묶음을 접었다. 줄을 옮길 때마다 오른쪽 페이지 제목이 바뀌었다.
- 위 화살표로 Database 줄에 가자 제목 "Database", 설명 글, Query Execution, Data Editor and Viewer, SQL Formatting 링크가 나왔다. Data Editor and Viewer 링크를 누르자 그 줄이 선택되고 포커스가 트리의 그 줄로 갔다.
- Cancel로 닫고 다시 Ctrl+Alt+S를 누르자 Data Editor and Viewer가 선택되어 열렸고 포커스도 그 줄에 있었다.
- Rocketbrain의 SQL 콘솔과 SQL 편집 창은 SQL 문서로 열려 VS Code의 빈 문서 안내 글이 나오지 않는다(안내 글은 일반 텍스트 빈 문서에만 나온다).
