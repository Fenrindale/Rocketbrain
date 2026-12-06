# DataGrip P2 작업 흐름 소스 감사 (0.82)

2026-12-04. [`workflow-screen-traceability-050.json`](workflow-screen-traceability-050.json)의 DataGrip P2 `missing-or-uncertain` 27개를 `src`, `desktop`, `package.json`, `test`의 등록 명령·실행 함수·시험과 대조했다. 이 감사에서 **DataGrip 요구를 직접 수행하는 경로와 의미 있는 시험이 함께 확인된 행은 0개**다. 아래의 Code OSS 편집기 동작과 Java 전용 구현을 DataGrip 직접 구현으로 계산하지 않았다. 원본 제품과 Rocketbrain 설치본에는 입력하지 않았다.

| ID | 현재 확인한 경계 |
| --- | --- |
| `DG-NEW-CLI-DATA-SOURCE` | 데이터 소스 목록·관리를 위한 사용자 CLI 프로토콜 및 시험 경로를 확인하지 못했다. 중앙 데이터 소스 창은 GUI 경로다. |
| `DG-NEW-CODE-FOLDING` | `desktop/keyboard-defaults.cjs`의 `editor.fold*` 단축키와 `test/desktop-native-viewport-folding-015.cjs`의 Database SQL 편집기 시험이 있다. 접기 동작은 **Code OSS 호스트 명령**이며 DataGrip식 기본 접힘 정책·설정 경로는 확인되지 않았다. |
| `DG-NEW-CLI-INSPECTION` | 검사 실행용 사용자 CLI 경로를 확인하지 못했다. Java 검사 GUI 명령은 별도 범위다. |
| `DG-NEW-CLI-FILE-TOOLS` | 파일 diff·format·merge를 묶은 사용자 CLI 경로와 시험을 확인하지 못했다. |
| `DG-NEW-CUSTOM-INSPECTIONS` | DataGrip 사용자 정의 검사 생성·등록·실행 경로를 확인하지 못했다. Java 검사 프로필의 기존 규칙 선택과 다르다. |
| `DG-NEW-DOCUMENTATION-WINDOW` | DataGrip SQL·DB 객체 Documentation 도구창 경로를 확인하지 못했다. `rocketbrain.editor.quickDocumentation`은 `package.json`에서 Java·Kotlin 편집기로 제한된다. |
| `DG-NEW-INLAY-HINTS` | `src/java/code-hints-vscode.js`의 provider와 `test/code-hints-host.js`는 Java·Kotlin만 대상으로 한다. DataGrip SQL provider·설정·시험을 확인하지 못했다. |
| `DG-NEW-LIGHTEDIT` | 프로젝트 없는 파일 열기는 있지만 LightEdit 모드의 진입·상태·복귀 경로와 시험을 확인하지 못했다. |
| `DG-NEW-MULTICURSOR` | `desktop/keyboard-defaults.cjs`의 `editor.action.*` 키 연결과 `test/desktop-native-shared-interaction-016.cjs`의 Database 모드 입력 시험이 있다. 선택·커서 엔진은 **Code OSS 호스트 기능**이다. |
| `DG-NEW-PRINT-FILES` | 파일 인쇄 명령·대화상자·시험을 확인하지 못했다. |
| `DG-NEW-REPAIR-IDE` | `src/java/cache-recovery-vscode.js`의 `ready`가 DataGrip 모드를 명시적으로 거부한다. `test/cache-recovery-vscode.test.js`의 `database mode cannot start Java recovery`가 거부를 시험한다. [별도 대조](datagrip-repair-ide-source-gap-081.md). |
| `DG-NEW-COMPOUND-RUN` | `src/java/workbench.js`의 `startRunGroup`와 `test/java-shared-runs.test.js`는 저장된 **Java** 실행 구성에 한정된다. DataGrip 구성의 묶음 실행 경로는 확인되지 않았다. |
| `DG-NEW-STRUCTURAL-SEARCH` | `src/java/source-analysis-vscode.js`의 `rocketbrain.java.structuralSearch`와 `test/java-structural-search-host.js`는 Java AST·classpath가 필요하다. DataGrip SQL 구조 검색·치환 경로는 확인되지 않았다. |
| `DG-NEW-STICKY-LINES` | DataGrip용 표시·이동·설정 경로와 시험을 확인하지 못했다. Code OSS 편집기 일반 설정 존재만으로 판정하지 않았다. |
| `DG-NEW-TODO` | TODO 주석 색인과 도구창의 직접 경로·시험을 확인하지 못했다. 일반 텍스트 검색과 다르다. |
| `DG-NEW-EDITOR-MACROS` | 편집 동작 기록·재생·저장 경로와 시험을 확인하지 못했다. |
| `DG-NEW-GENERAL-CLI` | 배포 앱의 DataGrip식 사용자 명령줄 진입·작업 프로토콜과 시험을 확인하지 못했다. 저장소의 빌드·시험 스크립트는 개발 도구다. |
| `DG-NEW-INSPECTION-PROFILES` | `src/java/inspections-vscode.js`의 프로필·범위는 Java 소스 전용이고, 가져오기·내보내기·공유 및 DataGrip SQL 검사 경로를 확인하지 못했다. |
| `DG-NEW-FILE-SCOPES-COLORS` | 사용자 파일 범위·색상 규칙과 도구창 적용 경로·시험을 확인하지 못했다. |
| `DG-NEW-FILE-SAVE-ACTIONS` | DataGrip식 저장 트리거·Actions on Save 설정·실행 시험을 확인하지 못했다. Code OSS 일반 저장 기능은 별개다. |
| `DG-NEW-ACCESSIBILITY` | DataGrip식 접근성 설정 흐름·전용 탐색/피드백 시험을 확인하지 못했다. Code OSS의 기본 접근성 기능을 직접 구현으로 계산하지 않았다. |
| `DG-NEW-FOLDER-DIFF-SYNC` | 두 폴더 비교·동기화의 선택·검토·적용 경로와 시험을 확인하지 못했다. 파일 단위 diff와 다르다. |
| `DG-CAND-XSLT-RUN` | XSLT 실행 구성·결과 라우팅 경로와 시험을 확인하지 못했다. |
| `DG-CAND-SPELLCHECKING` | DataGrip 사전·사용자 사전·검사 결과 경로와 시험을 확인하지 못했다. |
| `DG-CAND-EMMET` | 지원 파일 유형별 Emmet 확장 경로와 Database 모드 시험을 확인하지 못했다. Code OSS 내장 가능성은 별도 확인이 필요하다. |
| `DG-CAND-REGEX-EDITOR-TOOLS` | `src/db/embedded-language-vscode.js`의 정규식 검증은 **Java 문자열의 Java Pattern** 조각에 한정된다. DataGrip 편집기의 정규식 검사·설명·조각 편집 경로는 확인되지 않았다. |
| `DG-CAND-YAML-EDITOR` | YAML 문법을 사용하는 다른 기능은 있지만 DataGrip YAML 스키마 탐색·구조 편집 경로와 시험을 확인하지 못했다. |

`Code OSS 호스트 연결`은 설치본에서 입력이 통과했다는 범위를 기록할 수 있지만, Rocketbrain 독립 구현이나 원본 제품의 배치·설정·팝업 동등성을 증명하지 않는다. 모든 27개 행은 선택 화면 계약과 DataGrip 직접 소스 경로가 확보될 때까지 `missing-or-uncertain`으로 둔다.
