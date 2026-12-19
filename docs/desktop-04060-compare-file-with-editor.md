# Desktop 0.406.0: Compare File with Editor

IntelliJ IDEA 모드 Project 창과 DataGrip 모드 Files 창의 파일 메뉴에서 Compare With… 바로 다음에 Compare File with Editor가 나온다. 누르면 고른 파일을 왼쪽에, 앞에 있는 편집기의 내용을 오른쪽에 둔 비교 탭이 열린다.

## 원본에서 본 것

2026-12-19에 격리 프로젝트에서 보았다.

- DataGrip 2026.3, grid-observe: Files 창 notes.sql 메뉴는 Compare With…(Ctrl+D), Compare File with Editor, 구분선, Diagrams 순서였다.
- 편집기 앞에 console_17이 있을 때 Compare File with Editor를 누르자 "notes.sql - console_17.sql" 비교 탭이 열렸다. 왼쪽이 notes.sql, 오른쪽이 console_17.sql이고 위에 "1 difference"가 보였다. Ctrl+F4로 닫았다.
- IntelliJ IDEA 2026.3, ps-observe: JAR 파일 줄의 메뉴에도 Compare With… 다음에 Compare File with Editor가 있었다.

## 바뀐 것

- src/project-compare-vscode.js: Compare File with Editor가 고른 파일을 왼쪽, 편집기 내용을 오른쪽에 두고, 탭 이름을 "고른 파일 - 편집기 파일"로 한다. 전에는 반대 순서였다. 편집기가 디스크 파일이 아니어도(새 파일, 콘솔) 비교한다.
- src/extension.js, package.json: DataGrip 모드 Files 창용 `rocketbrain.db.files.compareFileWithEditor`.
- desktop/workbench/rocketbrainTitlebar.ts: `rocketbrain.tree.otherEditorFile` 키. Project 창이나 Files 창에서 파일 줄에 있고, 편집기가 다른 파일을 열고 있을 때만 참이다.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): IntelliJ IDEA Project 창 파일 메뉴와 DataGrip Files 창 파일 메뉴의 Compare With… 다음 줄.

## 원본과 다른 점과 내가 정한 것

- 편집기가 비었거나 고른 파일과 같은 파일을 열고 있을 때 원본이 줄을 어떻게 보이는지는 보지 않았다. 우리는 그때 줄을 숨긴다. 같은 파일끼리는 비교할 것이 없기 때문이다.
- 폴더 줄에는 이 줄을 두지 않는다. 원본에서도 폴더 메뉴에서는 보지 못했다.
- 비교 탭은 Code OSS 비교 편집기다. "1 difference" 같은 차이 수 표시는 없다.

## 시험

- test/desktop-compare-file-with-editor.test.js: 왼쪽과 오른쪽, 탭 이름, 디스크 파일이 아닌 편집기, 폴더와 빈 편집기와 같은 파일의 거절, 두 메뉴의 줄 자리와 조건, Files 창 명령, 작업대 키가 파일 줄과 편집기를 따라 바뀌는 것.

## 0.405.0 설치본에서 고친 것

- 0.405.0에서 DataGrip 모드 Files 창의 notes.sql 메뉴로 Repair IDE on File을 누르자 "Repair IDE: Refresh the file failed. dataGripFiles is not defined"가 떴다. Repair IDE에 넘긴 함수가 Files 창을 이름으로 불렀는데, Files 창은 extension.js에서 그보다 뒤, 데이터베이스 부분의 try 블록 안에서 만들어진다. 묶음 파일을 만들 때 그 선언의 이름이 바뀌었고 함수 쪽 이름은 어디에도 묶이지 않았다.
- src/extension.js: Repair IDE 앞에 Files 창을 다시 읽는 함수 자리를 두고, Files 창이 만들어지면 그 자리를 채운다.
- test/cache-recovery-vscode.test.js: extension.js를 설치본처럼 esbuild로 묶어, Repair IDE가 받는 함수가 Files 창의 refresh에 닿는지 본다. 고치기 전 코드에서는 이 시험이 실패한다.

## 설치본 결과

Windows 설치본 0.406.0(커밋 ac7e1def)을 프로필 s160으로 띄워 시험 폴더 qa-0403/dg의 DataGrip 모드와 qa-0404/ps의 IntelliJ 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)와 qa-0404/ps(IntelliJ 모드)다.
- DataGrip 모드 Files 창에서 notes.sql 메뉴의 Repair IDE on File을 누르자 "Repair IDE: step 1 is done. The chosen file was read again."과 Everything Works Now, Rescan Project Indexes가 떴다. 0.405.0의 "dataGripFiles is not defined"가 고쳐졌다. Everything Works Now로 닫았다.
- 편집기에 열린 파일이 없을 때 notes.sql 메뉴에는 Compare File with Editor가 없었다. cte.sql을 연 뒤에는 Compare With… 다음 줄에 있었고, 누르자 왼쪽에 notes.sql, 오른쪽에 cte.sql을 둔 "notes.sql - cte.sql" 비교 탭이 열렸다.
- IntelliJ 모드 Project 창에서 query.txt를 연 뒤 query.txt 자신의 메뉴에는 Compare File with Editor가 없었고, ps-tests.iml의 메뉴에는 Compare With… 다음에 있었다. 누르자 "ps-tests.iml - query.txt" 비교 탭이 열렸다.
- 비교 탭은 Ctrl+F4로 닫았고 파일은 바뀌지 않았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
