# Desktop 0.398.0: Override File Type

Project 창의 파일 메뉴와 편집기 탭 메뉴의 Override File Type이 움직인다. 파일 형식을 고르면 그 파일은 되돌릴 때까지 그 형식으로 열리고, 그 자리의 줄은 Revert File Type Override로 바뀐다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 chars.txt로 보았다.

- 파일 메뉴에서 Delete… 다음, 구분선 앞에 Override File Type이 있었다. 하위 메뉴가 아니라 바로 누르는 줄이다.
- 누르자 "Choose File Type"이라는 제목의 목록 팝업이 Project 창 위에 세로로 길게 열렸다. 파일 형식이 아이콘과 이름으로 대소문자를 가리지 않는 가나다(알파벳)순으로 있었고(.dockerignore (DockerIgnore), .gitignore (GitIgnore), …, C#, C++, …, exclude (GitExclude), …, Plain text, …, SQL, …, Yarn Lock), 첫 줄이 골라져 있었다. 그 파일의 지금 형식(Plain text)이 골라져 있지는 않았다.
- 목록에서 SQL을 골라 Enter를 누르자 팝업이 닫혔다. 같은 파일의 메뉴를 다시 열자 같은 자리에 Override File Type 대신 Revert File Type Override가 있었다.
- Revert File Type Override를 누르자 메뉴가 다시 Override File Type으로 돌아왔다. 프로젝트 파일(.idea/workspace.xml)은 이 사이에 바뀌지 않았다.
- 앞서 기록한 오른쪽 클릭 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts의 기록)에서 두 원본의 편집기 탭 메뉴와 DataGrip Files 창의 파일 메뉴에도 Override File Type이 있다.

## 바뀐 것

- 새 파일 src/file-type-overrides-vscode.js
  - rocketbrain.project.overrideFileType: Project 창의 줄이나 탭의 파일에 대해 "Choose File Type"을 열고, 고른 형식을 그 프로젝트의 작업 공간 상태에 적는다. 열려 있는 그 파일은 바로 그 언어가 된다.
  - rocketbrain.project.revertFileTypeOverride: 적은 것을 지우고, 열려 있는 파일에는 이름과 첫 줄로 편집기가 정하는 언어를 다시 준다.
  - 나중에 여는 파일도 적힌 형식으로 연다.
  - 덮어쓴 파일 목록을 rocketbrain.fileTypeOverrides 문맥 값으로 워크벤치에 알린다.
- 워크벤치(desktop/workbench/rocketbrainTitlebar.ts)
  - rocketbrain.desktop.chooseFileType: 편집기의 언어를 이름으로, 대소문자를 가리지 않는 순서로 늘어놓은 "Choose File Type" 목록 팝업(New 팝업과 같은 모양, 폭 255, 길면 스크롤)을 연다. 첫 줄이 골라져 있고, 글자를 치면 목록이 좁혀진다.
  - rocketbrain.desktop.usualFileType: 덮어쓰지 않았을 때 그 파일이 가질 언어.
  - 목록 팝업(desktop/workbench/rocketbrainNewElement.ts)에 목록 높이를 정하는 height를 더했다.
  - 컴파일된 워크벤치에도 언어 서비스를 넘긴다(desktop/patch-workbench.cjs).
- Project 트리(src/project-tree.js)는 덮어쓴 파일의 줄 종류에 ".typed"를 붙인다.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts)
  - IntelliJ IDEA의 Project 창 파일 메뉴: ".typed"가 없으면 Override File Type, 있으면 같은 자리에 Revert File Type Override.
  - 두 모드의 편집기 탭 메뉴: 탭의 파일이 rocketbrain.fileTypeOverrides에 있으면 Revert File Type Override, 아니면 Override File Type. Override File Type은 로컬 파일 탭에서만 켜진다.
  - 행 조건(w)에 "resource …" 조건을 쓸 수 있게 했다.

## 원본과 다른 점과 내가 정한 것

- 목록에는 원본의 파일 형식 대신 우리 편집기가 아는 언어를 둔다. 파일은 편집기가 가진 언어로만 열 수 있기 때문이다. 아이콘은 모두 같은 파일 아이콘이다.
- 원본이 덮어쓴 형식을 어디에 적는지는 보지 못했다(그 사이 프로젝트 파일은 그대로였다). 우리는 프로젝트마다 작업 공간 상태에 적는다.
- DataGrip의 Files 창 파일 메뉴(files-file)의 Override File Type은 아직 꺼 두었다. 그 창의 줄 종류를 정확히 비교하는 조건이 많아 다음에 바꾼다. DataGrip 모드의 탭 메뉴에서는 움직인다.
- 원본에서 덮어쓴 파일을 편집기에서 열어 보지는 않았다. 우리는 그 언어의 강조와 기능으로 연다.

## 시험

- test/file-type-overrides.test.js: 저장한 값 읽기, Override와 Revert가 상태, 열린 파일의 언어, 문맥 값을 바꾸는 것, 두 번째 Override 거절, 나중에 연 파일, Escape, 로컬이 아닌 파일 거절, 이미 적힌 값으로 여는 것, Project 트리의 ".typed", 파일 메뉴와 탭 메뉴의 줄 바뀜, "Choose File Type" 목록의 순서.

## 설치본 결과

Windows 설치본 0.398.0(커밋 9415be91)을 프로필 s160으로 띄워 시험 프로젝트 qa-0398/ps의 IntelliJ IDEA 모드와 Database 모드에서 확인했다.

- 시험 프로젝트 qa-0398/ps는 0.397.0의 모듈 파일 프로젝트에 SQL 문장을 적은 query.txt를 더한 것이다.
- Project 창 query.txt 메뉴의 Delete… 다음 줄에 Override File Type이 있었다. 누르자 Project 창 위에 "Choose File Type" 목록 팝업이 세로로 길게 열렸고 첫 줄이 골라져 있었다. 글자를 치자 친 글자가 제목 자리에 나오며 목록이 좁혀졌다.
- SQL 언어를 고르고 Enter를 누르자 열린 query.txt가 SQL 색으로 바뀌고 Project 창 아이콘도 바뀌었다(언어 sql). 같은 줄의 메뉴에는 같은 자리에 Revert File Type Override가 있었고, 편집기 탭 메뉴에도 Revert File Type Override가 있었다.
- 탭 메뉴의 Revert File Type Override를 누르자 plaintext로 돌아오고 Project 창 메뉴도 Override File Type으로 돌아왔다.
- Database 모드의 탭 메뉴에서도 Override File Type으로 SQLite SQL을 고르고(rocketbrain-sqlite) Revert File Type Override로 plaintext로 돌렸다.
- 다른 점: 목록에 Code OSS의 채팅 파일 형식(Agent, Instructions, Prompt, Skill), Search Result, Code Snippets와 우리 창에서만 쓰는 언어(Rocketbrain JDBC SQL 등)가 있었고, SQL은 "MS SQL"이라는 이름이었다. 0.399.0에서 고쳤다(커밋 1882096e).
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
