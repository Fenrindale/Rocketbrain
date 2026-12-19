# Desktop 0.405.0: DataGrip Files 창의 Repair IDE on File

DataGrip 모드 Files 창에서 파일과 폴더 메뉴의 Repair IDE on File이 켜진다. 지금까지 이 줄은 명령 없이 꺼져 있었다. IntelliJ IDEA 모드 Project 창의 같은 줄은 0.400.0에서 켰다(docs/desktop-04000-repair-file.md).

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-19에 보았다.

- Files 창의 notes.sql 메뉴에서 Repair IDE on File을 누르자 "IDE Repair" 풍선이 떴다. 모양과 단추는 IntelliJ IDEA의 같은 풍선과 같았다. 첫 단계가 끝났다는 말과 Everything Works Now, Rescan Project Indexes 단추가 있다.
- Everything Works Now를 눌러 닫았다. Rescan Project Indexes는 무거워서 누르지 않았다.

## 바뀐 것

- src/java/cache-recovery-vscode.js: `rocketbrain.recovery.repairFile`이 DataGrip 모드에서는 Java 엔진을 쓰지 않는다. Files 창이 그 파일을 다시 읽고, "Repair IDE: step 1 is done. The chosen file was read again." 알림에 Everything Works Now와 Rescan Project Indexes를 보인다. Rescan Project Indexes는 프로젝트의 SQL 파일 분석(`rocketbrain.db.projectAnalysis.restart`)을 처음부터 다시 하고, 끝나면 Everything Works Now만 있는 알림을 보인다.
- src/extension.js: Files 창을 다시 읽는 함수를 이 명령에 넘긴다.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): DataGrip Files 창 파일과 폴더 메뉴의 Repair IDE on File에 이 명령을 붙였다.

## 원본과 다른 점과 내가 정한 것

- 원본의 Rescan Project Indexes 다음 단계는 보지 않았다. 우리는 SQL 파일을 다시 읽은 뒤 끝낸다. IntelliJ IDEA 모드처럼 Re-sync Project 단계를 두지 않는 것은 DataGrip 프로젝트에 빌드 모델이 없기 때문이다.
- 알림은 원본의 풍선 대신 Code OSS 알림이다. 단추 이름과 순서는 원본과 같다.
- Files 창은 프로젝트 폴더 밖에 붙인 폴더도 보이므로, 로컬 파일이면 작업 폴더 밖이어도 받는다.

## 시험

- test/cache-recovery-vscode.test.js: DataGrip 모드에서 Java 엔진을 부르지 않고 Files 창만 다시 읽는 것, 알림 글과 단추, Rescan Project Indexes가 SQL 파일 분석을 다시 시작하는 것, 로컬 파일이 아닐 때 거절, Files 창 파일과 폴더 메뉴 줄의 명령.

## 0.404.0 설치본에서 고친 것

- 0.404.0에서 Project 창의 Kilo.java 줄로 Run 'Kilo.main()'을 누르자 실행은 "kilo ready 5"로 끝났지만, 프로젝트에 .vscode/settings.json이 새로 생겼다. 안에는 Breakpoints 창의 예외 중단점이 가리키는 예외 클래스가 들어 있었다. 워크벤치가 Java 모드에서 예외 클래스를 디버거에 넘길 때 확장이 그것을 작업 공간 설정으로 저장했기 때문이다. IntelliJ IDEA는 중단점을 프로젝트 파일에 쓰지 않는다.
- src/java/debug-exceptions.js: 창이 고른 예외 클래스는 확장이 들고 있다가 디버거에 넘기고, 작업 공간 설정에는 쓰지 않는다. 사람이 설정 파일에 직접 쓴 값은 창이 다른 값을 고르기 전까지, 그리고 그 설정이 바뀐 뒤에 다시 읽는다.
- test/java-debug-exceptions.test.js: 설정 쓰기가 불리면 실패하고, 손으로 바꾼 설정을 다시 읽는 것.

## 설치본 결과

Windows 설치본 0.405.0(커밋 460b0b9a)을 프로필 s160으로 띄워 시험 폴더 qa-0403/dg의 DataGrip 모드와 qa-0404/ps의 IntelliJ 모드에서 확인했다.

- 시험 폴더는 0.403.0 때 만든 qa-0403/dg(DataGrip 모드)와 0.404.0 때 만든 qa-0404/ps(IntelliJ 모드)다. qa-0404/ps에서는 0.404.0이 만든 .vscode/settings.json을 먼저 지웠다.
- DataGrip 모드 Files 창의 notes.sql 메뉴에 Reformat Code, Delete…, Override File Type, Exclude from Project, Run Current File, More Run/Debug, Open in Right Split, Open In, Local History 다음으로 Repair IDE on File과 Reload from Disk가 있었고 Repair IDE on File은 켜져 있었다.
- 다른 점: Repair IDE on File을 누르자 "Repair IDE: Refresh the file failed. dataGripFiles is not defined"가 떴다. Repair IDE에 넘긴 함수가 Files 창을 이름으로 불렀는데 Files 창은 extension.js에서 더 뒤, try 블록 안에서 만들어져 묶음 파일에서 그 이름이 묶이지 않았다. 0.406.0에서 고친다.
- IntelliJ 모드 Project 창에서 Kilo.java 줄의 Run 'Kilo.main()'을 누르자 "kilo ready 5"가 찍혔고, 프로젝트에 .vscode 폴더가 생기지 않았다. 0.404.0의 차이가 고쳐졌다.
- 띄운 지 1분쯤에 처음 누른 Run은 "The code navigation provider timed out"으로 실행되지 않았고, 20초 뒤 다시 누르자 실행되었다. Java 엔진이 아직 준비 중이었다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
