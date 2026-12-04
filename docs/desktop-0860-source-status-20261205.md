# Desktop 0.86.0 소스 상태

2026-12-05. 내장 확장 버전은 0.237.0이다. 이번 변경은 저장된 원본 UI 관찰, DataGrip 공식 화면 계약, 실제 Enterprise 사본의 비공개 검증을 구분해 반영했다.

| 영역 | 이번에 연결한 동작 | 남은 범위 |
| --- | --- | --- |
| IntelliJ Project Options | Speed Search, Resize, Remove from Sidebar, Help를 실제 메뉴 순서와 동작에 연결 | `Edit Scopes`의 사용자 정의 scope 편집·저장·필터링과 원본 하위 팝업 입력 대조 |
| DataGrip 빈 Database Explorer | Demo SQLite 클릭으로 독립 예제 파일을 생성·저장하고 다시 열어 SQL 편집기 진입 | Demo PostgreSQL·MySQL, Cloud 3종, 원본 샘플 데이터·결과 편집 동일성 |
| Database Output | 활성 SQL 에디터의 마지막 결과에 따라 Output/Result를 고르고, 비결과 문장 완료는 Output을 연다 | 결과 위치·자동 열림·포커스 설정, 원본과 설치본의 같은 입력 대조 |
| Enterprise Gradle·Java | 비공개 대형 사본의 16개 Java 소스 루트를 관리형 JDT가 모두 읽고 같은 소스 루트의 실제 메서드 호출 정의를 반환 | 전체 Gradle 모델, 모듈 간 정의, 설치본 Ctrl+클릭 입력 |

각 변경의 근거와 제한은 [Project Options](idea-project-options-source-090.md), [Demo SQLite](datagrip-demo-sqlite-090-source.md), [Demo MySQL·PostgreSQL의 서버 요구사항](datagrip-demo-mysql-postgresql-gap-091.md), [Database Output](database-output-follow-editor-source-086.md), [Enterprise JDT](enterprise-gradle-real-jdt-source-090.md)에 있다.

통합 집중 시험은 **316개 통과, 1개 환경 미설정으로 건너뜀, 실패 0개**였다. 건너뛴 것은 별도 환경 변수가 필요한 Enterprise JDT 통합 시험이며, 그 시험은 비공개 실제 사본에서 별도로 1/1 통과했다. VSIX의 41개 파일 내용과 ZIP CRC를 검증하고 [0.86 격리 설치 후보](desktop-0860-package-candidate-20261205.md)의 Workbench·확장 해시를 영수증과 대조했다. 선택한 Windows 키맵 원장 400행의 정적 대조는 유지되지만, 실제 설치본 입력 판정은 아니다.

Windows 잠금 해제 알림 전 원본 IntelliJ·DataGrip과 Rocketbrain 설치본에 새 입력을 보내지 않았다. 선택 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**의 원본·설치본 동일 조건 관문은 그대로다. 공개 GitHub Release는 이 관문을 충족한 버전으로 간주하지 않는다.
