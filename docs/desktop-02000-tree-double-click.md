# Desktop 0.200.0 트리 더블클릭 펼치기

0.200.0에서는 트리 행을 한 번 누르면 선택만 하고, 더블클릭하면 펼치거나 접는다. 원본 IntelliJ IDEA와 DataGrip이 이렇다. Database Explorer의 표와 뷰는 더블클릭하면 원본처럼 데이터를 열고 행은 펼치지 않는다.

## 원본 기록

- DataGrip 2026.3 Database Explorer: 접힌 `sqlite_master`를 한 번 누르면 선택만 된다(`orig-dg/explorer-single-click-0197.png`). `Server Objects`를 더블클릭하면 펼쳐진다(`orig-dg/explorer-dbl-folder-0198.png`). 표 `people`을 더블클릭하면 `people` 데이터 편집기가 열리고 행은 접힌 채로 남는다(`orig-dg/explorer-dbl-table-0198.png`).
- IntelliJ IDEA 2026.3 Project 트리: 접힌 `.idea`를 한 번 누르면 선택만 되고 더블클릭하면 펼쳐진다(`orig-idea/project-single-0198.png`, `project-dbl-0198.png`).

관찰 뒤 두 원본은 원래 상태로 되돌렸다.

## 0.199.0까지의 동작

Code OSS 기본값(`workbench.tree.expandMode`가 `singleClick`)대로 펼칠 수 있는 행을 한 번 누르면 펼쳐졌다. 0.198.0 설치본에서 연결된 `MySQL 8.4 QA`를 한 번 누르자 펼쳐졌고, 더블클릭하면 첫 클릭에 접히고 둘째 클릭은 아무 일도 하지 않았다.

## 바꾼 것

| 부분 | 0.199.0 | 0.200.0 |
| --- | --- | --- |
| 펼칠 수 있는 행을 한 번 누르기 | 펼치거나 접는다 | 선택만 한다 |
| 펼칠 수 있는 행 더블클릭 | 첫 클릭에 펼치거나 접는다 | 펼치거나 접는다 |
| 펼치기 단추 누르기 | 펼치거나 접는다 | 같다 |
| Database Explorer 표·뷰 더블클릭 | 데이터를 연다 | 데이터를 열고 행은 펼치지 않는다 |
| 연결되지 않은 데이터 소스 더블클릭 | 연결한다 | 같다 |

워크벤치가 `workbench.tree.expandMode` 기본값을 `doubleClick`으로 등록한다. 사용자가 설정을 바꾸면 그 값이 이긴다. Database Explorer에서 데이터를 여는 표나 뷰 행의 둘째 클릭은 트리가 이미 처리한 것으로 표시해, 트리가 그 행을 펼치지 않는다. 별도 창으로 띄운 Database Explorer에도 같다.

## 남은 차이

- Code OSS 트리는 파일이나 명령이 달린 행을 한 번 누르면 연다(`workbench.list.openMode`). 원본 IntelliJ IDEA Project 트리에서 이미 탭으로 열린 `pom.xml`을 한 번 누르면 선택만 되고 활성 탭은 `App.java`로 남는다(`orig-idea/project-file-single-0200.png`). 이 설정은 Rocketbrain의 여러 트리에서 명령이 달린 행에도 걸리므로, 그 행들을 살핀 뒤 따로 바꾼다.

## 시험

- `test/desktop-workbench.test.js`: 워크벤치가 등록하는 기본 설정에 `workbench.tree.expandMode: doubleClick`이 있다.
- `test/desktop-workbench-database-explorer-clicks.test.js`: 데이터를 여는 표 행의 둘째 클릭은 처리된 것으로 표시되고 더블클릭이 표를 연다. 첫 클릭, 폴더 행, 열 수 없는 표 행은 표시하지 않는다. 표시를 빼면 실패한다.
- 오프라인 시험이 소스 빌드 전에 도는 `test/verify-source-contributions.test.cjs`도 돈다. 0.199.0 첫 빌드는 새로 고친 Code OSS 파일을 소스 패치 목록에 넣지 않아 이 시험에서 멈췄다.

## 설치본 결과

빌드 48783583615(커밋 9efa6a2e)의 설치본을 새 상태로 띄워 DataGrip 모드로 바꾸고 MySQL 데이터 소스를 추가했다. setup SHA-256은 `7166795ec56a387e8e223248f8fab68ce76765a2016f4d647e16a88eeb7b2dee`이다.

| 확인 | 결과 |
| --- | --- |
| 접힌 `MySQL 8.4 QA`를 한 번 누르기 | 선택만 되고 접힌 채다 |
| 같은 행 더블클릭 | 펼쳐져 `rocketbrain_fixture`가 보인다 |
| `rocketbrain_fixture`, `tables 8` 더블클릭 | 차례로 펼쳐져 표 8개가 보인다 |
| 표 `departments` 더블클릭 | `departments` 데이터 편집기가 열리고 행은 접힌 채다 |
| Files의 `.idea`를 한 번 누르기 | 선택만 된다 |
| `.idea` 더블클릭 두 번 | 펼쳐졌다가 다시 접힌다 |
| Files의 `observe.sql`을 한 번 누르기 | `observe.sql`이 미리보기 탭으로 열린다. 다음 버전에서 고친다 |
