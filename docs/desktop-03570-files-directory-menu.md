# Desktop 0.357.0 Files 창 디렉터리 행 메뉴

Database 모드 Files 창에서 디렉터리 행의 오른쪽 클릭 메뉴가 원본 DataGrip의 디렉터리 행 메뉴를 원본 순서대로 보인다. 0.356.0까지는 Rocketbrain 행 몇 개(Copy…, Exclude Folder 등)만 보였다. 0.355.0 설치본에서 찾은 Reformat Code와 Optimize Imports의 차이 두 가지도 고쳤다.

## 원본 기록

DataGrip 2026.3 격리본(grid-observe 프로젝트, `_local/qa-0351/observed.md`의 "Reformat Code from the Files window", 2026-12-18). 디렉터리 reports(안에 daily.sql 하나)에서 보았다.

- 주 메뉴: Attach Directory to Project…, New, 구분선, Cut [Ctrl+X], Copy [Ctrl+C], Copy Path/Reference…, Paste [Ctrl+V], 구분선, Add to Agent Context, 구분선, Find Usages [Alt+F7], Find in Files… [Ctrl+Shift+F], Replace in Files… [Ctrl+Shift+R], Inspect Code…, 구분선, Rename… [Shift+F6], Refactor, Bookmarks, 구분선, Reformat Code [Ctrl+Alt+L], Delete… [Delete], Exclude from Project, 구분선, Open In, 구분선, Local History, Git, Repair IDE on File, Reload from Disk, 구분선, Compare With… [Ctrl+D], 구분선, Diagrams.
- 파일 행과 달리 Find in Files…와 Replace in Files…가 있고, Override File Type, Run, More Run/Debug, Open in Right Split, Attach Data Source, Change Dialect는 없다.
- New: SQL File, 구분선, File, Scratch File [Ctrl+Alt+Shift+Insert], Directory, Markdown File, 구분선, Data Source in Path. 파일 행의 Query Console과 Query File…은 없다.
- Refactor: Rename… [Shift+F6], 구분선, Inline…(꺼짐) [Ctrl+Alt+N], 구분선, Move Directory… [F6], Copy Directory… [F5], Safe Delete…(꺼짐) [Alt+Delete].
- Bookmarks: Add Bookmark [F11]. Open In: Explorer, Open in Associated Application, Path Popup [Ctrl+Alt+F12], Terminal. Local History: Show History…, 구분선, Show Project History…, Recent Changes [Alt+Shift+C], Put Label…. Diagrams: Show Diagram… [Ctrl+Alt+Shift+U], Show Diagram Popup… [Ctrl+Alt+U].
- Git 하위 메뉴는 관찰 도구로 열리지 않아 내용을 보지 못했다.

## 바뀐 것

- Files 창 디렉터리 행 메뉴가 위 행을 원본 순서로 보인다. 파일 행 메뉴와 같은 동작을 쓰는 행은 같은 명령으로 동작한다.
- 디렉터리에서 동작하는 행: Attach Directory to Project…, New의 SQL File·File·Scratch File·Directory·Markdown File, Cut, Copy, Copy Path/Reference…, Paste, Find in Files…, Replace in Files…, Rename…, Refactor의 Rename…·Move Directory…·Copy Directory…, Add Bookmark, Reformat Code, Delete…, Exclude from Project, Open In의 네 행, Local History의 네 행, Reload from Disk.
- Find in Files…와 Replace in Files…는 그 디렉터리를 범위로 연다.
- Exclude from Project는 디렉터리를 프로젝트에서 뺀다(예전 Exclude Folder와 같은 동작).
- Optimize Imports와 Reformat Code의 Optimize imports가 Java 파일의 쓰지 않는 import를 실제로 지운다. 0.355.0 설치본에서는 Java 지원이 "Organize imports" 동작의 편집 내용을 동작을 풀어(resolve) 달라고 해야만 주어서, import가 그대로 남았다.
- "Reformat Code" 창 첫 줄의 경로가 대문자 드라이브 글자로 시작한다(D:/…). 0.355.0 설치본에서는 d:/…였다.

## 원본과 다른 점과 내가 정한 것

- Data Source in Path, Add to Agent Context, Find Usages, Inspect Code…, Inline…, Repair IDE on File, Compare With…, Diagrams의 두 행은 Rocketbrain에 아직 동작이 없어 꺼 두었다. 파일 행에서도 꺼져 있는 행들이다.
- Safe Delete…는 원본에서도 꺼져 있어 꺼 두었다.
- Git은 하위 메뉴를 보지 못해 꺼진 한 행으로 두었다. 파일 행 메뉴를 기록할 때(2026-12-10)는 이 프로젝트에 Git 행이 없었다.
- 예전 디렉터리 행에 보이던 Rocketbrain 행은 원본 메뉴로 바뀌면서 사라졌다. Copy…는 Refactor ▸ Copy Directory…로, Exclude Folder는 Exclude from Project로 옮겨 갔다.

## 시험

- `test/project-reformat.test.js`: import 정리 동작을 풀어서 받고, 경로를 슬래시와 대문자 드라이브 글자로 쓴다.
- `test/desktop-workbench.test.js`: Files 창 디렉터리 행 메뉴가 기록한 행을 순서대로 보이고, Find in Files…, Replace in Files…, Reformat Code, Exclude from Project, Move Directory…, Copy Directory…가 각 명령을 갖는다. New와 Refactor 하위 메뉴가 기록대로이고, Safe Delete…와 Git은 꺼져 있다.

## 설치본 결과

설치한 0.357.0(커밋 57fddebf)에서 시험용 프로젝트로 확인했다. 0.356.0 확인 때 만든 sql/fmt/messy.sql과 0.355.0 확인 때 만든 src/main/java/demo/fmt/Messy.java를 썼다.

- Database 모드 Files 창에서 디렉터리 sql/fmt의 메뉴가 기록한 순서로 보였다. Add to Agent Context, Find Usages, Inspect Code…, Git, Repair IDE on File, Compare With…는 꺼져 있었다. Refactor 하위 메뉴는 Rename…, Inline…(꺼짐), Move Directory… F6, Copy Directory… F5, Safe Delete…(꺼짐)였다.
- Find in Files…는 Scope가 Directory로 골라진 창을 열었다. "crate"를 찾으니 fmt 안의 messy.sql 한 곳만 보였다. Replace in Files…도 같은 범위로 열렸다(바꾸기는 누르지 않았다). Directory 경로가 "d:\…"처럼 소문자 드라이브 글자였다. 0.358.0에서 고쳤다.
- Move Directory…는 "Move" 창("Move directory D:\…\sql\fmt", To directory는 sql)을, Copy Directory…는 "Copy" 창을 열었다. 둘 다 Escape로 닫았다. Copy 창 첫 줄이 "Copy file …"이고 Open in editor가 켜져 있었다. 원본 DataGrip은 "Copy directory …"이고 Open in editor가 꺼져 있다. 0.358.0에서 고쳤다.
- Reformat Code는 "Reformat Code" 창을 열었고 첫 줄 경로가 "D:/…"로 대문자 드라이브 글자였다. 0.355.0 설치본의 차이가 사라졌다.
- Exclude from Project는 누르지 않았다.
- Java 모드 Project 트리에서 Messy.java의 Optimize Imports가 쓰지 않는 import 두 줄을 지웠다. fmt의 Reformat Code에서 Optimize imports를 켜고 Run을 누르니 import가 지워지고 서식도 정리되었다. 0.355.0 설치본의 차이가 사라졌다.
- 파일을 다시 쓴 직후 fmt를 오른쪽 클릭해 Reformat Code를 누른 한 번은 "Project: Select local files or directories in Project." 오류가 났다. fmt를 고른 채, 또 다른 행을 고른 채 다시 해 보니 둘 다 창이 열려 되풀이되지 않았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
