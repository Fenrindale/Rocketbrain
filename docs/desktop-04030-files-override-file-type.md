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

설치본 확인 전.
