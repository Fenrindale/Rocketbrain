# Desktop 0.401.0: Mark File As ▸ Excluded

IntelliJ IDEA 모드의 Project 창에서 파일 메뉴의 Mark File As ▸ Excluded가 움직인다. 모듈 파일(.iml)이 있는 모듈의 파일을 그 모듈 파일에서 제외하고, 제외한 파일에서는 같은 자리에 Cancel Exclusion이 있다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 chars.txt로 보았다. 본 뒤 모듈 파일을 원래 바이트로 되돌리고 Synchronize했다.

- 파일 메뉴의 Mark File As 하위 메뉴에는 Excluded 한 줄만 있었다.
- Excluded를 누르자 창 없이 모듈 파일 ps-observe.iml의 content 안, 마지막 excludeFolder(build) 다음에 `<excludeFolder url="file://$MODULE_DIR$/chars.txt" />` 줄이 생겼다. 원본은 파일을 다시 쓰면서 마지막 줄바꿈도 없앴다.
- Project 창의 chars.txt는 제외된 모양(아이콘 표시와 제외 색의 줄)이 되었다.
- 그 파일의 Mark File As 하위 메뉴에는 Excluded 대신 Cancel Exclusion 한 줄이 있었다. 누르자 그 줄이 모듈 파일에서 빠졌다.

## 바뀐 것

- src/java/folder-roles.js의 fileRole: 파일을 가진 모듈에 편집할 수 있는 모듈 파일이 있고 파일이 제외된 폴더 안에 있지 않으면 kinds, 모듈 파일이 그 파일을 이름으로 제외하면 excluded.
- src/java/project-structure-vscode.js: 명령 rocketbrain.java.markFile(excluded 또는 notExcluded). 0.397.0의 setFolderInModuleFile로 모듈 파일에 excludeFolder 줄을 쓰거나 빼고 Java 모델을 다시 읽는다. Java 엔진의 소스 경로는 건드리지 않는다.
- src/project-tree.js: 그런 파일 줄은 종류에 ".kinds", 제외된 파일은 ".kinds.excluded"를 붙인다.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): Mark File As 하위 메뉴에 Excluded와 Cancel Exclusion을 두고, 제외 여부에 따라 하나만 보인다. 모듈 파일이 없으면 Excluded는 꺼진다.

## 원본과 다른 점과 내가 정한 것

- 우리는 모듈 파일의 마지막 줄바꿈을 그대로 둔다.
- 제외한 파일의 Project 창 모양은 아직 바뀌지 않는다.
- 모듈 파일이 없는 프로젝트(Maven, Gradle)에서 원본이 무엇을 하는지는 보지 않았다. 우리는 줄을 꺼 둔다.
- 제외된 폴더 안의 파일도 줄을 꺼 둔다. 원본에서는 보지 않았다.

## 시험

- test/java-mark-file-excluded.test.js: Excluded가 쓰는 줄과 자리, Cancel Exclusion, 다시 누를 때의 거절, 소스 폴더의 Java 파일, 제외된 폴더 안의 파일, 모듈 파일이 없는 모듈, 메뉴에 보이는 줄.

## 설치본 결과

Windows 설치본 0.401.0(커밋 4ec84c81)을 프로필 s160으로 띄워 시험 프로젝트 qa-0401/ps의 IntelliJ IDEA 모드에서 확인했다.

- 시험 프로젝트 qa-0401/ps는 0.400.0의 시험 프로젝트를 그대로 복사한 것이다(모듈 파일 ps-tests.iml, 제외 폴더 made).
- IntelliJ IDEA 모드 Project 창 query.txt 메뉴의 Mark File As 하위 메뉴에 Excluded 한 줄이 켜져 있었다.
- 다른 점: Excluded를 누르자 모듈 파일은 그대로이고 오른쪽 아래에 "Choose a file of the project." 오류가 떴다. 인자를 가진 메뉴 줄은 전달 명령을 거치는데, 그 명령이 트리의 줄을 함께 넘기는 명령 목록에 rocketbrain.java.markFile이 없었다. 0.402.0에서 고쳤다.
- 같은 명령을 파일과 함께 직접 부르자 모듈 파일의 excludeFolder(made) 다음 줄에 `<excludeFolder url="file://$MODULE_DIR$/query.txt" />`가 생겼고, 그 뒤 메뉴의 Mark File As에는 Cancel Exclusion 한 줄이 보였다.
- Cancel Exclusion도 메뉴에서는 같은 오류가 났다. 직접 부르자 그 줄이 빠지고 모듈 파일이 처음과 같은 바이트(md5 1417e2ce)로 돌아왔다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
