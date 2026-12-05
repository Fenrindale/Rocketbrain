# 216행 기능표의 전달 주체 재판정

2026-12-05 공개 소스 `bc1a63a9`에서 `status: implemented`와 `delivery: none`이 동시에 있던 36행을 조사했다. `delivery`는 현재 코드의 제공 주체다. 아래 표는 확장 활성화에서 기능 등록, 명령·언어 서비스·결과 뷰의 진입, 해당 구현 파일로 이어지는 **소스 경로**를 행마다 기록한다. 파일이 존재한다는 이유만으로 판정하지 않았으며, 현재 원본 제품과 Rocketbrain 설치본에 새 입력을 보내지 않았다.

35행은 기존 행에 적힌 제한된 범위의 등록 경로가 Rocketbrain 코드에 있으므로 `delivery: rocketbrain`으로 바로잡고 `구현` 상태를 유지했다. DG-075도 결과 스냅샷 비교 경로는 있으나 다중 테이블 데이터셋 명령이 Desktop 프로필에서 빠져 있다. 이 행은 `delivery: rocketbrain`과 `부분 구현`으로 판정했다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**으로 그대로다.

표의 `유지`는 기능 동작을 이번에 재검증했다는 뜻이 아니다. 등록 코드와 각 행에 이미 적힌 제한된 범위·과거 시험 근거가 모순되지 않는다는 판정이다. UI 위치, 취소·오류·재시작, 원본 제품과의 흐름 동등성은 이 표에서 합격 처리하지 않았다.

| ID | 소스 등록 → 실행 연결 | 판정과 이유 |
| --- | --- | --- |
| IDEA-009 | `src/extension.js` → `java/editing-vscode.js` → `java/live-templates.js`의 Java 완성 제공자·삽입 명령 | `구현` 유지, Rocketbrain. Java 편집 등록에서 템플릿과 postfix 코드로 진입한다. |
| IDEA-014 | `src/extension.js` → `java/utilities-vscode.js`의 `newFileFromTemplate` → `java/file-templates.js` | `구현` 유지, Rocketbrain. 파일 생성 명령과 템플릿 렌더러가 연결된다. |
| IDEA-020 | `src/extension.js` → `java/source-analysis-vscode.js`의 값·호출 추적 명령 → `java/source-analysis-model.js` | `구현` 유지, Rocketbrain. 두 추적 명령이 컴파일 결과의 flow 분석을 호출한다. |
| IDEA-022 | `src/extension.js` → `java/source-analysis-vscode.js`의 클래스 다이어그램 명령 → `java/source-diagram-view.js` | `구현` 유지, Rocketbrain. 분석 보고서를 다이어그램 뷰로 연다. |
| IDEA-023 | `src/extension.js` → `java/navigation-vscode.js`의 `dependencyGraph` → `java/dependency-workspace.js`·`java/dependency-attribution.js` | `구현` 유지, Rocketbrain. Javac 참조와 빌드 선언을 고르는 실제 명령이 있다. 최초 근거의 문서 전용 소스 인용도 보강했다. |
| IDEA-038 | `src/extension.js` → `java/inspections-vscode.js`의 프로젝트·이름별 검사 명령 → `java/inspection-profiles.js` | `구현` 유지, Rocketbrain. 프로필을 선택하고 진단을 게시하는 경로가 있다. |
| IDEA-039 | `src/extension.js` → `java/inspections-vscode.js`의 중복 검사 명령 → `java/inspection-analysis.js` | `구현` 유지, Rocketbrain. 별도 중복 탐색 명령이 분석기를 호출한다. |
| IDEA-049 | `src/extension.js` → `java/utilities-vscode.js`의 스크래치 열기·실행 명령 → `java/scratch-engine.js` | `구현` 유지, Rocketbrain. 저장한 JShell 파일과 실행 명령의 경로가 있다. |
| IDEA-061 | `src/extension.js` → `jpa/entity-scaffold-vscode.js` → `jpa/entity-existing-relationships-vscode.js`의 관계 검토 → `jpa/entity-existing-keys.js` | `구현` 유지, Rocketbrain. 기존 엔티티의 관계 검토가 파생 키 분석으로 이어진다. |
| IDEA-087 | `src/extension.js` → `java/jvm-diagnostics-vscode.js`의 JFR 기록·열기 명령 → `java/jvm-diagnostics.js` | `구현` 유지, Rocketbrain. JVM 녹화 명령과 분석 경로가 있다. |
| IDEA-088 | `src/extension.js` → `java/jvm-diagnostics-vscode.js`의 힙 덤프 명령 → `java/hprof-vscode.js`·`java/hprof-graph.js` | `구현` 유지, Rocketbrain. HPROF 뷰와 참조 그래프가 등록 명령에서 열린다. |
| IDEA-089 | `src/extension.js` → `java/jvm-diagnostics-vscode.js`의 스레드 캡처·열기 명령 → `java/jvm-diagnostics-model.js` | `구현` 유지, Rocketbrain. 스레드 스냅샷과 잠금 보기 경로가 있다. |
| IDEA-102 | `src/extension.js` → `http/vscode.js`의 요청·워크플로 실행 명령 | `구현` 유지, Rocketbrain. HTTP 문서 실행과 환경 선택 명령이 등록된다. |
| IDEA-103 | `src/extension.js` → `http/openapi-vscode.js`의 검사·요청·Java/Spring 생성 명령 → `http/openapi.js` | `구현` 유지, Rocketbrain. OpenAPI 진단과 생성 동작이 명령에서 이어진다. |
| DG-020 | `src/extension.js` → `db/lazy-catalog-vscode.js`의 `browseObjectNames` → `db/lazy-catalog.js` | `구현` 유지, Rocketbrain. 이름 페이지를 고른 뒤 객체 상세를 지연 조회한다. |
| DG-021 | `src/extension.js` → `db/database-admin-vscode.js`의 `systemCatalog` 명령 → `db/database-admin-metadata.js` | `구현` 유지, Rocketbrain. 시스템 스키마·객체 브라우저가 메타데이터 API를 호출한다. |
| DG-025 | `src/extension.js` → `db/schema-erd-vscode.js`의 논리 관계 편집 → `db/schema-erd.js` | `구현` 유지, Rocketbrain. 저장 범위와 관계 검증을 거쳐 다이어그램에 넣는 경로가 있다. |
| DG-026 | `src/extension.js` → `db/sql-vscode.js`의 `manageVirtualSchemas` → `db/virtual-schema-overlays.js` | `구현` 유지, Rocketbrain. SQL 편집기의 저장·적용·제거 명령으로 가상 정의를 사용한다. |
| DG-028 | `src/extension.js` → `db/sql-vscode.js`의 SQL 완성 제공자 → `db/join-catalog.js` | `구현` 유지, Rocketbrain. 관찰한 FK·논리 관계의 JOIN 후보를 편집 위치로 제공한다. |
| DG-033 | `src/extension.js` → `db/sql-vscode.js`의 `previewDdl`·문서 재분석 → `db/ddl-script-indexes.js` | `구현` 유지, Rocketbrain. 스크립트 DDL의 가상 상태를 후속 분석에 반영한다. |
| DG-036 | `src/extension.js` → `db/sql-editing-vscode.js`의 SQL Code Action 제공자·검토 후 적용 명령 | `구현` 유지, Rocketbrain. 빠진 JOIN과 이름 수정안을 편집기에 제안한다. |
| DG-041 | `src/extension.js` → `db/sql-editing-vscode.js`의 `insertTemplate` → `db/sql-templates.js` | `구현` 유지, Rocketbrain. 관찰한 카탈로그 문맥의 자리표시자 템플릿을 삽입한다. |
| DG-049 | `src/extension.js` → `db/session-tools-vscode.js`의 `setTransactionIsolation` → `db/transaction-isolation.js` | `구현` 유지, Rocketbrain. 콘솔 세션 상태 검사 뒤 격리 수준 선택을 적용한다. |
| DG-052 | `src/database-workbench.js`의 MySQL 서비스 활동 reporter → `db/activity-log-vscode.js`의 로그 열기 명령 | `구현` 유지, Rocketbrain. 관리되는 연결 작업의 기록 수집과 로그 뷰가 연결된다. |
| DG-053 | `src/extension.js` → `db/session-tools-vscode.js`의 저장·검색·재실행 명령 → `db/saved-queries.js` | `구현` 유지, Rocketbrain. 프로필 바인딩을 확인한 뒤 저장 SQL을 연다. |
| DG-056 | `src/extension.js` → `db/explain-plan-vscode.js`의 시각 계획·측정·비교 명령 → `db/explain-plan-review.js` | `구현` 유지, Rocketbrain. 계획 캡처에서 후보 검토 화면으로 진입한다. |
| DG-067 | `src/database-workbench.js`의 `rocketbrain.results` 뷰 등록 → `src/results.js`·`src/ui/results.js`의 보기 선택 | `구현` 유지, Rocketbrain. Grid·Record·Tree·Text·Transpose가 한 결과 뷰에 등록된다. |
| DG-068 | 같은 결과 뷰 → `src/results.js`의 배치 저장 → `db/result-layouts.js` | `구현` 유지, Rocketbrain. 열 순서·숨김·고정의 저장 및 복원 경로가 있다. |
| DG-070 | 같은 결과 뷰 → `src/results.js`의 내보내기 메시지 → `db/result-export.js`·`db/result-xlsx.js` | `구현` 유지, Rocketbrain. JSON·XLSX·INSERT 파일 생성 경로가 있다. |
| DG-073 | `src/extension.js` → `db/table-transfer-vscode.js`의 전체 키 확인·이력·복구 SQL 명령 → `db/table-transfer-verification.js` | `구현` 유지, Rocketbrain. 전송 대조 진행과 운영자 검토 명령이 등록된다. |
| DG-075 | `src/database-workbench.js` → `db/result-snapshots.js` → `db/saved-result-compare.js`; 다중 테이블 경로는 `db/dataset-workflow-vscode.js` | **`부분 구현`으로 변경**, Rocketbrain. 결과 스냅샷 비교는 살아 있지만 `desktop-extension-profile.js`가 `datasetWorkflows` 명령을 Desktop에서 제외한다. 기존 `desktopAssessment: partial`과 일치시켰다. |
| DG-076 | 결과 뷰 → `src/results.js`의 분석 메시지 → `db/result-analysis.js` | `구현` 유지, Rocketbrain. 차트 집계와 JSON 내보내기 경로가 있다. |
| DG-084 | `src/extension.js` → `db/sql-vscode.js`의 `previewDdl` → `db/ddl-model.js` | `구현` 유지, Rocketbrain. 로컬 DDL을 연결 없는 SQL 분석 범위에 적용한다. |
| DG-085 | `src/extension.js` → `db/schema-ddl-export-vscode.js`의 `exportDdl` → `db/schema-ddl-export.js`·`db/schema-ddl-programs.js` | `구현` 유지, Rocketbrain. 스키마 DDL 검토 문서를 생성하는 명령이 있다. |
| DG-086 | `src/extension.js` → `db/schema-erd-vscode.js`의 `schema.diagram` → `db/schema-erd-view.js` | `구현` 유지, Rocketbrain. 라이브 카탈로그에서 ERD 웹뷰를 연다. |
| DG-087 | 같은 ERD 뷰 → `db/schema-erd-vscode.js`의 배치 저장·JSON·PNG 동작 | `구현` 유지, Rocketbrain. 다이어그램 배치를 보존하고 파일로 내보내는 경로가 있다. |

기존 [092 감사](feature-evidence-audit-092.md)의 36건은 **판정 전 최초 스냅샷**이다. 현재 [216행 재생성 대조표](feature-evidence-crosswalk-092.json)는 충돌 0건, 직접 소스 경로 미인용 18건, 직접 테스트 경로 미인용 19건, 근거 파일 누락 0건이다. 아직 소스·테스트를 직접 인용하지 않은 나머지 행의 별도 검토는 이어져야 한다.
