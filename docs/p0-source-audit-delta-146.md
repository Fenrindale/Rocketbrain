# P0 화면 소스 감사 보충: 0.146

2026-12-06. Desktop 0.134 소스 헤드를 대상으로 한 [0.135 화면별 재검토](p0-source-recheck-001-023-135.json)와 [후반부 재검토](p0-source-recheck-024-046-135.json) 이후 바뀐 소스만 기록한다. 기존 23개 제한 경로·23개 부분 경로 집계를 최신 전체 재집계로 취급하지 않는다. 원본과 설치본의 동일 입력 수락은 **0/322**다.

| 화면 | 현재 소스 근거 | 여전히 열린 범위 |
| --- | --- | --- |
| P0-SCREEN-001 Project | `src/project-window-vscode.js`의 루트 New에 Module이 있으며 `src/java/new-module-vscode.js`, `src/java/new-module-core.js`, `test/new-module-vscode.test.js`가 정적 Maven·Gradle 부모 변경 검토, 생성, Java 재동기화 경로를 검사한다. | 원본 New Module 마법사 단계·기본값·JDK 선택과 설치본 결과를 대조하지 않았다. |
| P0-SCREEN-017 Test Runner | `src/java/testing-history.js`는 작업공간 상태에 최대 20개 실행 기록을 저장한다. `test/java-test-history.test.js`는 상태를 다시 읽는 경로를 검사한다. | 결과창의 전체 상태·필터·커버리지 표현과 재시작 후 실제 설치본 화면은 검증하지 않았다. |
| P0-SCREEN-039 Compare | `src/project-compare-vscode.js`와 `test/project-window.test.js`는 Project의 Compare With File·Compare Directories와 취소·폴더 결과 미리보기 경로를 검사한다. | 원본의 3-way·폴더 비교 상호작용과 설치본 동일 입력은 대조하지 않았다. |
| P0-SCREEN-045 File Cache Conflict | `desktop/workbench/rocketbrainFileConflict.ts`와 `test/desktop-workbench.test.js`는 별도 결정창, 취소, 디스크/메모리 선택, Show Difference, 경합 재확인을 검사한다. | 원본 팝업의 위치·문구·결과 및 실제 설치본 외부 파일 변경은 대조하지 않았다. |

이 보충은 오래된 감사 JSON을 덮어쓰거나 `partial`을 `implemented`로 승격하지 않는다. 네 화면의 소스 진입·결과 근거를 최신 상태로 연결하고, 원본·설치본 검사를 별도 수락 관문으로 남긴다.
