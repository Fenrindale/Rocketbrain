# Desktop 0.459.0: Search Everywhere 창

두 번 Shift, 머리 막대의 돋보기, Navigate ▸ Search Everywhere로 여는 검색 창을 IntelliJ IDEA와 DataGrip의 창 모양으로 다시 만들었다. 입력란에 `/`를 치면 원본의 명령 목록이 나온다.

## 원본에서 본 것

IntelliJ IDEA 2026.3(ps-observe)과 DataGrip 2026.3(grid-observe)에서 2026-12-22에 보았다. 입력란은 연 때의 글로 돌려놓았다. IDEA의 검색 기록에는 명령 행에서 Enter를 한 번 눌러 `/system`이 더해졌다.

### 창

- 크기는 700x600이고 제목이 없다. 프레임 가운데에 서고, 위쪽 끝은 프레임 위에서 높이의 약 5분의 1 아래다(높이 992인 프레임에서 205 px).
- 머리 줄의 왼쪽은 탭이다. IntelliJ IDEA는 All, Classes, Files, Symbols, Actions, Text이고 DataGrip은 All, Database, Files, Code, Actions, Text다. 고른 탭은 둥근 칸으로 채워진다.
- 머리 줄의 오른쪽은 탭마다 다르다.
  - All: `Include non-project items` 체크 상자, Preview, Filter, Open in Find Tool Window(26x24 아이콘 버튼).
  - Classes, Files, Symbols, Code: `Project Files ▾` 범위, Preview, Filter, Open in Find Tool Window.
  - Actions: `Include disabled actions` 체크 상자, 흐린 Open in Find Tool Window.
  - Text: `Project Files ▾`, `All file types ▾` 목록, Preview, Open in Find Tool Window. 입력란 오른쪽에 Cc, W, .*가 있다.
  - DataGrip Database: `All Data Sources ▾`, Preview, 데이터베이스 버튼, Filter, Open in Find Tool Window.
- 입력란 왼쪽의 돋보기 ▾는 전에 고른 검색 목록을 연다. 입력란 오른쪽의 흐린 글 `Type / to see commands`는 All과 Database 탭에만 있다.
- Tab은 다음 탭으로 간다(끝에서 처음으로). 글은 탭을 바꿔도 남고 창을 다시 열 때도 남는다.
- 글이 없으면 All은 최근 파일을 보여 준다. 다른 탭은 머리 줄과 입력란만 남아 높이가 87 px이 된다.

### 결과 줄

- 한 줄에 아이콘, 이름(맞는 글자 강조), 흐린 위치가 서고 오른쪽 끝에 모듈 이름과 폴더 아이콘이 있다. 파일은 `src\demo`, 클래스는 `of demo`, 기호는 `sum() of demo.Dates`처럼 위치를 적는다.
- Actions는 이름 뒤에 굵은 단축키, 오른쪽 끝에 흐린 묶음 이름(`Git`, `Code | Code Completion`)이 있다. 옵션 행은 오른쪽에 켜고 끄는 스위치가 있고, 설정 페이지 행은 `Settings > Git`처럼 적는다.
- Text는 코드 줄을 색과 함께 보이고 오른쪽에 파일 이름과 줄 번호를 적는다.
- All에서 글을 치면 파일이 먼저, 그 다음 동작이 나온다. 묶음 제목이나 구분선은 없다.
- 맨 아래 줄 왼쪽은 고른 줄의 경로이고 오른쪽은 `Open In Right Split` 링크다. Actions 탭에서는 `Assign Shortcut Alt+Enter`다.
- All의 Filter는 Actions, Calculator, Classes, Config keys, Endpoints, Files, Git, Non-indexable files, Recent Files, Run Configurations, Symbols, Text, Top Hit 체크 목록과 All, None, Invert 버튼이다.
- Preview를 켜면 목록이 위 절반, 고른 파일의 편집기가 아래 절반에 선다.

### `/` 명령

- `/`만 치면 명령이 먼저 나오고 그 아래에 `/`로 찾은 보통 결과가 이어진다.
- IntelliJ IDEA: /appearance, /debug, /editor, /editor.preferences.folding, /editor.preferences.tabs, /editor.title.kotlin, /language, /PluginAutoUpdate, /plugins, /preferences.editor, /run, /system, /templates, /url. /debug와 /run 옆에는 `Start Run Configuration in 'Debug' mode`, `… 'Run' mode`가, /url 옆에는 `Search Endpoints`가 있다.
- DataGrip은 /url과 /editor.title.kotlin이 없고 /db 명령 열두 개가 더 있다. /db(Go to database object), /db.columns, /db.constraints, /db.data-sources, /db.indices, /db.namespaces, /db.roles, /db.scripting, /db.servers, /db.synonyms, /db.tables, /db.types.
- `/sys`처럼 명령의 앞부분을 치면 그 명령과, 낱말이 맞는 옵션들이 나온다. 명령 행에서 Enter를 누르면 입력란이 `/system `이 되고 그 명령의 목록이 나온다.
- 옵션 목록: /appearance 24행, /editor 80행(DataGrip 61행), /editor.preferences.folding 33행, /editor.preferences.tabs 35행, /preferences.editor 12행, /system 12행, /language 2행. 행마다 스위치가 있고, `Toggle 'File System Sync' Widget` 같은 행에는 없다.
- /run과 /debug는 실행 구성 이름 뒤에 `Debug(Enter) / Run(Shift+Enter)`를 적는다. 원본에서는 이 행에서 Enter를 누르지 않았다.
- /db 명령은 이름을 친 뒤에야 목록이 나온다(`/db.tables cr` → `crate main [second.sqlite]`).

## 바뀐 것

- desktop/workbench/rocketbrainSearchEverywhere.ts: 새 창. 원본의 탭과 도구, 한 줄 결과, 아래 줄, Filter 목록, 검색 기록, `/` 명령과 옵션 목록(원본에서 적어 온 행), 키(Tab, 위아래, Ctrl+위아래, Page Up/Down, Enter, Shift+Enter, 두 번 Shift, Escape, 창 밖 누르기)를 둔다.
- desktop/workbench/rocketbrainTitlebar.ts: 옛 검색 대화 상자(약 400줄)를 지우고 새 창을 부른다.
- desktop/workbench/rocketbrainWorkbench.css: 옛 검색 대화 상자의 모양을 지우고 새 창의 모양을 넣었다.
- src/navigation.js: 결과 줄에 폴더, 프로젝트 폴더, 줄 번호, 종류, 스키마를 붙인다. `/`로 시작하는 검색은 창이 맡으므로 Code OSS 설정을 결과로 내지 않는다. Open In Right Split는 파일을 편집기 옆에 연다.
- desktop/patch-workbench.cjs와 소스 목록 세 곳에 새 모듈을 넣었다.

## 원본과 다른 점과 내가 정한 것

- Preview 버튼은 아직 동작이 없어 꺼 둔다. DataGrip Database 탭의 `All Data Sources ▾`도 꺼 둔다. 옛 창의 `Current schema` 고르기는 원본에 없어 뺐다.
- 옛 창의 Git 탭과 Tabs 버튼, 제목, 닫기 버튼, 뒤 배경 어둡게 하기는 원본에 없어 뺐다.
- All의 Filter에서 Rocketbrain이 찾지 않는 원천(Calculator, Config keys, Endpoints, Git, Non-indexable files, Recent Files, Run Configurations, Top Hit)은 체크된 채로 꺼 둔다.
- Actions 탭은 지금 모드의 주 메뉴 행을 이름, 적어 둔 단축키, 메뉴 경로(`Edit | Find Usages`)로 보인다. 원본의 묶음 이름은 동작 묶음에서 오므로 다를 수 있다. Settings 체크 상자와 Settings 페이지도 함께 찾는다. Assign Shortcut Alt+Enter는 꺼 둔다.
- `/` 명령의 옵션 목록은 원본에서 적어 온 행이다. 같은 이름의 Settings 체크 상자가 Rocketbrain 설정을 가질 때만 스위치가 켜지고 꺼진다. 그렇지 않은 행은 남지만 흐리고 누를 수 없다.
- /plugins, /PluginAutoUpdate, /templates, /url, /language, /editor.title.kotlin과 DataGrip의 /db.data-sources, /db.roles, /db.servers, /db.synonyms, /db.types는 행만 있고 고를 수 없다.
- `/`만 쳤을 때 명령 아래에 이어지는 보통 결과는 없다.
- /run과 /debug는 Java 모드에서 Rocketbrain 실행 구성을 보인다. 행에 적힌 대로 Enter는 디버그, Shift+Enter는 실행이다. DataGrip 모드에서는 고를 수 없다.
- /db는 모든 종류, /db.tables는 표와 뷰, /db.columns, /db.constraints, /db.indices, /db.namespaces, /db.scripting은 그 종류의 객체를 Database 탭의 검색으로 찾는다.
- Text 결과의 코드 줄에는 색이 없다. 데이터베이스 객체 줄의 `[second.sqlite]` 같은 데이터 소스 이름은 아직 없다.
- 창 안의 Ctrl+N, Ctrl+Shift+N, Ctrl+Alt+Shift+N, Ctrl+Shift+A는 그 탭으로 간다. All 탭에서 두 번 Shift는 Include non-project items를 바꾼다.

## 시험

- test/desktop-workbench.test.js: 창의 자리와 탭, 탭마다의 도구, 결과 줄과 아래 줄, Filter, Tab으로 탭 바꾸기, 빈 탭의 짧은 창, Enter로 열기, 다시 열 때 남은 글, Open in Find Tool Window, Open In Right Split. 두 제품의 `/` 명령 목록, 명령 행 Enter, 옵션 스위치와 설정이 없는 옵션. Text의 Cc, W, .*와 파일 형식. DataGrip Database 탭의 종류 Filter와 /db.tables. Actions 탭의 주 메뉴 행. 늦게 온 결과 버리기, Escape와 창 밖 누르기.
- test/search-everywhere-popup.test.js: `/`로 시작하는 검색은 결과가 없고, 파일 줄은 폴더와 프로젝트 폴더를 가지며, 옆으로 열기.
- test/support/desktop-workbench-harness.js: 가짜 작업대의 뿌리 요소가 같은 이름의 처리기를 모두 부른다. 0.458.0의 상태 표시줄 종이 클릭 처리기를 덮어써 Database Explorer 두 번 누르기 시험이 깨져 있었다.
- test/desktop-git-window.test.js: Shelf 시험이 Commit 창의 탭이 화면에 보일 때까지 기다린다. 빨리 볼 때 가끔 깨졌다.

## 0.458.0 설치본에서 고친 것

- Local History 창의 비교 편집기 오른쪽에 있던 회색 띠(Code OSS의 개요 눈금자)를 없앴다.
- Commit 창에서 파일을 다른 목록으로 옮기면 OK를 누른 때 트리가 바로 바뀐다. 0.458.0 설치본은 1.2초 뒤에 바뀌었다. 변경을 다시 읽기 전에 창이 옮긴 결과를 먼저 그리고, 새 목록의 id를 창이 정해 확장에 넘겨 행이 그대로 남는다(desktop/workbench/rocketbrainGitBranches.ts, src/vcs/git-changelists.js). test/desktop-git-changelists.test.js가 OK 바로 뒤의 트리를 본다.

## 설치본 결과

0.459.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Shift 두 번: 700x600 창이 편집기 위 가운데에 열렸다. 탭 줄은 Database 모드에서 All, Database, Files, Code, Actions, Text, Java 모드에서 All, Classes, Files, Symbols, Actions, Text였다. 입력란 오른쪽에 "Type / to see commands"가 있고, 아래쪽에 고른 줄의 경로와 Open In Right Split이 있다.
- `/`: 명령 줄(/appearance, /db, /db.tables, /debug, /editor, /plugins 등)이 나오고 동작이 없는 명령은 흐리다. `/sys`에서 `/system` 줄을 고르고 Enter를 누르면 그 아래 System 설정 줄과 스위치가 나왔다. 동작이 없는 설정은 흐리다.
- `/editor show whitespaces`: Show whitespaces 줄에서 Enter를 누르면 스위치가 켜지고 편집기 설정이 바뀌었다. 다시 Enter로 끄고 처음 값으로 돌렸다.
- Actions 탭에서 `commit`: Commit Alt+0, Commit... Ctrl+K, Skip Commit 등이 메뉴 경로와 함께 나왔고 아래쪽에 Assign Shortcut Alt+Enter가 흐리게 있다. Text 탭은 Project Files, All file types, Cc, W, .* 를 보였다. Escape로 닫혔다.
- Java 모드 Ctrl+N: Classes 탭이 열렸다. Java 서버가 준비된 뒤 `Calc`에 Calc of demo, CalcTest of demo가 나왔다.
- Local History 창: 비교 편집기 오른쪽의 회색 띠가 없어졌다.
- Commit 창: side.sql을 새 목록 Probe459로 옮기고 OK를 누르자 0.15초 안에 트리가 `Probe459 1 file`로 바뀌었다. 되돌린 이동도 바로 보였다. 목록은 지웠다.
- 다른 점: Ctrl+N을 Java 서버가 준비되기 전에 누르면 Classes 탭이 비어 있다. 글을 다시 치면 나온다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 61)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
