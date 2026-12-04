# 기능표의 직접 파일 근거 재검토

2026-12-05. Desktop 0.87.0·내장 확장 0.238.0 소스 후보의 216행 기능표에서 직접 소스 경로가 없는 18행과 직접 테스트 경로가 없는 19행을 다시 확인했다. 아래 경로는 실제 등록·구현 또는 기존 검증 코드와 각 행의 제한된 `scope`를 대조해 추가했다. **경로의 존재는 해당 테스트가 이번 회차에 실행됐거나, 설치본과 원본이 같다는 증거가 아니다.**

| 구분 | 재검토 결과 |
| --- | ---: |
| 직접 구현 소스 경로를 보강한 행 | 18 |
| 의미가 맞는 기존 테스트 경로를 보강한 행 | 7 |
| 직접 테스트가 없는 Code OSS 호스트 제공 행 | 12 |
| 현재 직접 소스 미인용·전달 주체 충돌·누락 파일 | 0·0·0 |
| 원본·설치본 동일 입력 수락 | 화면 0/322·공급자 0/357·키맵 0/400 |

## 구현 소스 경로

| 행 | 직접 경로와 연결 범위 |
| --- | --- |
| IDEA-027 | `src/java/inline-method-vscode.js`: 컴파일 검토 뒤 메서드·지역 변수 인라인 |
| IDEA-034 | `src/java/java-conversion-vscode.js`, `src/java/java-conversion.js`: 람다·익명 클래스·지원 루프 변환 |
| IDEA-037 | `src/java/java-cleanup-vscode.js`: 파일 정리 명령과 검토 |
| IDEA-042 | `src/java/module-runtimes-vscode.js`: 모듈 JVM 선택·상태 |
| IDEA-052 | `src/spring/project-tools.js`: 기존 starter 의존성 편집 |
| IDEA-059 | `src/jpa/derived-query.js`: Spring Data 메서드 경로 분석 |
| IDEA-060 | `src/jpa/jpql.js`: 제한된 JPQL 이름·경로 바인딩 |
| IDEA-065 | `src/spring/endpoint-contracts.js`: 엔드포인트·Feign 계약 분석 |
| IDEA-070 | `src/java/workbench-tasks.js`: Gradle 포함 빌드 작업 탐색·실행 |
| IDEA-072 | `src/java/delegated-build-vscode.js`: Maven·Gradle 위임 빌드 진입 |
| IDEA-083 | `src/java/kotlin-coroutine-debug-vscode.js`: Kotlin 코루틴 디버그 명령 |
| IDEA-092 | `src/vcs/shelf-vscode.js`: 선택 변경 보관·복원 |
| IDEA-105 | `src/database-workbench.js`: 작업공간 SQL 콘솔·세션·결과 |
| IDEA-119 | `src/db/embedded-language-vscode.js`: Java 문자열 조각의 언어 편집 |
| DG-031 | `src/db/sql-dml-returning.js`: MySQL·MariaDB RETURNING 구문 판정 |
| DG-040 | `src/db/sql-format.js`: SQL 형식화 진입 |
| DG-081 | `src/db/object-editor-vscode.js`: 객체 소스 검토·배포 명령 |
| DG-089 | `src/db/local-sql-grounding-vscode.js`: 로컬 모델 SQL 초안·후속 질문 흐름 |

## 기존 테스트 경로

| 행 | 직접 경로와 검증 범위 |
| --- | --- |
| IDEA-100 | `test/kubernetes-explorer.test.js`, `test/kubernetes-explorer-host.js`: 클러스터·Helm 경로 |
| DG-046 | `test/mysql.integration.test.js`: 같은 콘솔의 임시 테이블·변수 |
| DG-048 | `test/mysql.test.js`, `test/mysql.integration.test.js`: 명시적 트랜잭션·자동 커밋 |
| DG-050 | `test/mysql.test.js`, `test/mysql.integration.test.js`: 취소·연결 종료·재연결 |
| DG-062 | `test/grid.integration.test.js`, `test/results.test.js`: 셀 변경 충돌·그리드 편집 UI |
| DG-063 | `test/grid.integration.test.js`: 변경 검토·커밋·되돌리기 |
| DG-069 | `test/results.test.js`: CSV·클립보드·셀/행 복사 |

남은 12행은 IDEA-004·005·013·074·090·093·101·106·108·112·114와 DG-088이다. 이들은 `delivery: vscode-core`로 선언한 호스트 기본 기능이다. 현재 저장소에는 각 원본 동작을 직접 수행한 테스트가 없으므로 관련 없는 Rocketbrain 테스트를 붙이지 않았다. 기능표에는 테스트 미인용을 그대로 남기며, 설치본의 해당 메뉴·키·상태를 원본과 같은 조건에서 검증해야 한다.

`node scripts/audit-feature-evidence-092.mjs --check`가 216행의 파일 존재와 현재 분류를 재계산한다. 원본과 Rocketbrain 설치본에는 이 회차에 입력하지 않았다.
