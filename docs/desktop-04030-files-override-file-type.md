# Desktop 0.403.0: DataGrip Files 창의 Override File Type

DataGrip 모드 Files 창의 파일 메뉴에서 Override File Type이 움직이고, 형식을 덮어쓴 파일에서는 같은 자리에 Revert File Type Override가 있다. 0.398.0에서 IntelliJ IDEA Project 창과 두 모드의 탭 메뉴에 넣은 것과 같은 명령이다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-19에 보았다.

- Files 창 notes.sql의 메뉴: Reformat Code, Delete…, Change Dialect (Generic SQL) to…, Override File Type, Exclude from Project 순서다.
- Override File Type을 누르자 그 줄 옆에 "Choose File Type" 목록이 떴다. IntelliJ IDEA의 목록과 같은 모양이다. Escape로 닫아 형식은 바꾸지 않았다.
- 덮어쓴 뒤의 Revert File Type Override는 0.398.0에서 IntelliJ IDEA로 본 것을 따른다.

## 바뀐 것

- src/db/datagrip-files-vscode.js: 형식을 덮어쓴 파일의 줄은 종류가 "rocketbrain.dbFiles.file.typed"다. 폴더와 제외한 파일은 그대로다.
- src/database-workbench.js와 src/extension.js: Files 창이 덮어쓴 형식을 묻고, 덮어쓰기가 바뀌면 Files 창을 다시 그린다.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): Files 창 파일 메뉴의 범위가 ".typed" 줄도 받는다. Override File Type은 ".typed"가 아닌 줄에서, Revert File Type Override는 ".typed" 줄에서 보인다.
- package.json의 Files 창 파일 줄 조건 6개와 Reformat Code, Compare With…의 줄 확인(src/project-reformat-vscode.js, src/project-compare-vscode.js)도 ".typed" 줄을 받는다.

## 원본과 다른 점과 내가 정한 것

- 목록의 줄은 0.398.0처럼 우리 편집기가 아는 언어다.
- 원본 SQL 파일 메뉴의 Change Dialect (…) to…와 Attach Data Source는 우리 기록에 없다. 이번에는 넣지 않았고 따로 기록해 둔다.
- Files 창의 Repair IDE on File은 그대로 꺼 둔다. 원본 DataGrip도 IntelliJ IDEA와 같은 "IDE Repair" 알림을 띄웠지만, 우리 복구 단계는 Java 프로젝트용이다.

## 시험

- test/datagrip-files-override-file-type.test.js: 덮어쓴 파일의 줄 종류, 메뉴에 보이는 두 줄과 나머지 줄, package.json 조건.
- test/project-reformat.test.js: ".typed" 줄의 Reformat Code.

## 설치본 결과

Windows 설치본 0.403.0(커밋 d1ba7820)을 프로필 s160으로 띄워 시험 폴더 qa-0403/dg의 DataGrip 모드에서 확인했다.

- 시험 프로젝트 qa-0403/dg는 이번에 만든 폴더다. SQL 파일 둘(cte.sql, notes.sql), data.csv, readme.txt, 하위 폴더 reports가 있고 데이터 소스는 붙이지 않았다.
- Database 모드에서 Files 창의 readme.txt 메뉴에 Reformat Code, Delete… 다음으로 Override File Type과 Exclude from Project가 있었다. data.csv의 메뉴도 같았다.
- Override File Type은 "Choose File Type" 목록을 열었다. 글자를 치면 목록이 좁혀졌고, ini를 쳐서 Ini를 고르자 목록이 닫혔다.
- 그 뒤 readme.txt 메뉴의 같은 자리가 Revert File Type Override로 바뀌었다. 그것을 누르자 다시 Override File Type이 되었다.
- 다른 점: 처음 띄울 때 아래쪽 Git 창이 "command 'rocketbrain.gitWindow.request' not found"를 보이고 그대로 남았다. 확장이 명령을 등록하기 전에 창이 물었고 Git 저장소가 없는 폴더에서는 다시 묻지 않았다. 0.404.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
