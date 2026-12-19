# Desktop 0.400.0: Repair IDE on File

IntelliJ IDEA 모드의 Project 창에서 파일과 폴더 메뉴의 Repair IDE on File이 움직인다. 누르면 바로 첫 단계(프로젝트 파일과 Java 프로젝트 모델을 다시 읽기)를 하고, 알림에서 Everything Works Now 또는 Rescan Project Indexes를 고르게 한다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 src/demo/App.java로 보았다.

- 파일 메뉴의 Git 아래, 구분선 앞에 Repair IDE on File이 있다. 앞서 기록한 메뉴에서 폴더 메뉴에도 같은 줄이 있다.
- 누르자 창이나 확인 없이 오른쪽 아래에 "IDE Repair" 알림이 떴다. 첫 복구 단계 'Refresh Indexable Files'를 마쳤다는 내용이고, 링크는 Everything Works Now와 Rescan Project Indexes 두 개였다.
- Everything Works Now를 누르자 알림이 닫혔다. Rescan Project Indexes는 프로젝트 전체의 색인을 다시 만들기 때문에 누르지 않았다.

## 바뀐 것

- src/java/cache-recovery-vscode.js
  - Repair IDE의 첫 단계(파일 트리와 Java 프로젝트 모델 다시 읽기)와 그 뒤 단계(Rescan Project Indexes, Re-sync Project)를 나눠, Repair IDE on File도 같이 쓴다.
  - rocketbrain.recovery.repairFile은 이제 묻지 않고 첫 단계를 하고 "Repair IDE: step 1 is done…" 알림에 Everything Works Now와 Rescan Project Indexes를 둔다. Rescan Project Indexes를 고르면 Repair IDE의 두 번째 단계부터 이어 간다.
  - 예전에는 "파일 단위 복구는 없다"는 경고를 띄우고 프로젝트 복구를 할지 물었다.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): IntelliJ IDEA Project 창의 파일 메뉴와 폴더 메뉴의 Repair IDE on File이 이 명령을 부른다.

## 원본과 다른 점과 내가 정한 것

- 원본은 그 파일의 색인만 다시 읽는다. 우리에게는 파일 하나의 색인을 따로 다시 읽는 수단이 없어서 파일 트리와 Java 프로젝트 모델 전체를 다시 읽는다.
- 알림의 문장은 Rocketbrain의 말로 썼다.
- DataGrip Files 창의 Repair IDE on File은 그대로 꺼 둔다. 우리 복구 단계가 Java 프로젝트용이기 때문이다.

## 시험

- test/cache-recovery-vscode.test.js: Repair IDE on File이 첫 단계를 하고 Everything Works Now에서 멈추는 것, Rescan Project Indexes에서 색인 다시 만들기로 이어지는 것, 파일과 폴더 메뉴의 줄이 이 명령을 부르는 것.

## 설치본 결과

설치본 확인 전.
