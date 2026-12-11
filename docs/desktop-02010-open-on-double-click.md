# Desktop 0.201.0 더블클릭으로 열기

0.201.0에서는 Project 트리나 Files 트리에서 파일을 한 번 누르면 선택만 하고, 더블클릭하면 연다. 원본 IntelliJ IDEA와 DataGrip이 이렇다. 행을 누르면 무언가를 여는 다른 목록과 트리도 같다.

## 원본 기록

- IntelliJ IDEA 2026.3 Project 트리: 이미 탭으로 열린 `pom.xml`을 한 번 누르면 선택만 되고 활성 탭은 `App.java`로 남는다(`orig-idea/project-file-single-0200.png`).
- DataGrip 2026.3 Files 트리: 이미 탭으로 열린 `observe.sql`을 한 번 누르면 선택만 되고 활성 탭은 `console [observe.sqlite]`로 남는다(`orig-dg/files-single-0200.png`).

관찰 뒤 두 원본의 포커스를 편집기로 되돌렸다.

## 0.200.0까지의 동작

Code OSS 기본값(`workbench.list.openMode`가 `singleClick`)대로 행을 한 번 누르면 열었다. Rocketbrain의 Project 트리와 DataGrip Files 트리는 파일 행에 Open File 명령을 달고 있어, 한 번 누르면 파일이 열렸다. 0.200.0 설치본에서 Files의 `observe.sql`을 한 번 누르자 미리보기 탭으로 열렸다.

## 바꾼 것

| 부분 | 0.200.0 | 0.201.0 |
| --- | --- | --- |
| Project·Files 트리에서 파일 한 번 누르기 | 연다 | 선택만 한다 |
| 파일 더블클릭 | 연다 | 같다 |
| 명령이 달린 다른 트리 행 (Problems, 검색 결과, Services, Docker 등) | 한 번 누르면 실행한다 | 더블클릭하면 실행한다 |
| 빈 Database Explorer의 데이터 소스 만들기 단추 | 한 번 누르면 연다 | 같다. 워크벤치가 그린 단추라 이 설정과 상관없다 |

워크벤치가 `workbench.list.openMode` 기본값을 `doubleClick`으로 등록한다. 사용자가 설정을 바꾸면 그 값이 이긴다.

## 남은 차이

- Docker 트리의 컨테이너 로그와 Compose 정보는 이제 더블클릭해야 열린다. 원본 Services 도구 창에서 행을 한 번 눌렀을 때의 동작은 아직 기록하지 않았다.
- Find Usages 미리보기는 전처럼 선택하면 보인다. 코드를 보면 미리보기를 켠 채 더블클릭할 때 소스로 옮기지 않고 미리보기만 다시 연다. 설치본에서는 아직 확인하지 않았다.

## 시험

- `test/desktop-workbench.test.js`, `test/desktop-workbench-database-explorer-clicks.test.js`: 워크벤치가 등록하는 기본 설정에 `workbench.list.openMode: doubleClick`이 있다.

## 설치본 결과

빌드 48789562828(커밋 653cc174)의 설치본을 새 상태로 띄워 DataGrip 모드로 바꿨다. setup SHA-256은 `0cd5578049d8a58f1eba6d2c1486b597b539f26eb5e46ce98d6babedddfed435`이다.

| 확인 | 결과 |
| --- | --- |
| Files의 `observe.sql`을 한 번 누르기 | 선택만 되고 탭이 생기지 않는다 |
| `observe.sql` 더블클릭 | `observe.sql`이 일반 탭으로 열린다. 미리보기 탭이 아니다 |
| MySQL 데이터 소스를 추가하고 표 `departments`를 한 번 누르기 | 선택만 되고 탭이 생기지 않는다 |
| `departments` 더블클릭 | `departments` 탭이 하나 열리고 행은 접힌 채다 |

## 다음에 볼 것

원본 IntelliJ IDEA Settings의 Editor › General › Editor Tabs에 `Enable preview tab`이 있고, 설명은 Project 도구 창에서 한 번 눌러 고른 파일을 미리보기 탭에 보여 준다고 한다. 격리한 원본 설정에는 이 값이 저장되어 있지 않고, 원본에서 파일을 한 번 눌러도 탭이 열리지 않았다(`orig-idea/settings-editor-tabs-0201.png`). Rocketbrain은 Code OSS 기본값대로 미리보기 탭이 켜져 있다.
