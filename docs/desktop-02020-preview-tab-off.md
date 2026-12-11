# Desktop 0.202.0 미리보기 탭 끄기

0.202.0에서는 Settings의 Editor › General › Editor Tabs에 있는 Enable preview tab이 기본으로 꺼져 있다. 원본 IntelliJ IDEA와 DataGrip이 이렇다. 열린 파일은 늘 일반 탭이 된다.

## 원본 기록

- IntelliJ IDEA 2026.3 Settings의 Editor › General › Editor Tabs 아래쪽에 `Enable preview tab`이 있다. 설명은 Project 도구 창에서 한 번 눌러 고른 파일을 미리보기 탭에 보여 준다고 한다(`orig-idea/settings-editor-tabs-0201.png`). 격리한 원본 설정 폴더에는 이 값이 저장되어 있지 않다. 그 원본에서 Project 트리의 `pom.xml`을 한 번 눌러도 탭이 열리지 않았으므로, 기본값은 꺼짐이다.

창은 Escape로 닫아 값을 바꾸지 않았다.

## 0.201.0까지의 동작

Rocketbrain Settings의 같은 자리에 `Enable preview tab`이 있지만, Code OSS 기본값대로 켜져 있었다. 0.200.0 설치본에서는 Files의 `observe.sql`을 한 번 누르자 미리보기 탭으로 열렸다. 0.201.0부터는 파일을 더블클릭해야 열리고 그때는 일반 탭이 되지만, 한 번 눌러 여는 다른 길에서는 미리보기 탭이 남아 있었다.

## 바꾼 것

| 부분 | 0.201.0 | 0.202.0 |
| --- | --- | --- |
| Settings › Editor Tabs › Enable preview tab 기본값 | 켜짐 | 꺼짐 |
| 열린 파일의 탭 | 여는 방법에 따라 미리보기 탭일 수 있다 | 일반 탭 |

워크벤치가 `workbench.editor.enablePreview` 기본값을 `false`로 등록한다. 사용자가 켜면 그 값이 이긴다.

## 시험

- `test/desktop-workbench.test.js`, `test/desktop-workbench-database-explorer-clicks.test.js`: 워크벤치가 등록하는 기본 설정에 `workbench.editor.enablePreview: false`가 있다.

## 설치본 결과

빌드 48797404747(커밋 91750692)의 설치본을 새 상태로 띄워 DataGrip 모드로 바꿨다. setup SHA-256은 `4faa43b623660733fdf884c7ea520c187b7b8f507454f84a2f3fb78219e2772d`이다.

| 확인 | 결과 |
| --- | --- |
| Ctrl+Alt+S › Editor › General › Editor Tabs | `Enable preview tab`이 꺼져 있다 |
| Files의 `observe.sql` 더블클릭 | 일반 탭(미리보기 아님) |
| 이어서 `md-probe.md` 더블클릭 | 일반 탭이 하나 더 생기고 `observe.sql` 탭도 남는다 |

## 남은 차이

Rocketbrain Settings의 Editor Tabs 페이지는 항목마다 설명 줄이 달린 목록이다. 원본은 Appearance, Tab Order 같은 묶음 아래 체크박스와 라디오 단추를 놓는다. 페이지 배치는 따로 맞춰야 한다.
