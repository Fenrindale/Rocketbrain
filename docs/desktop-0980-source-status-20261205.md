# Desktop 0.98.0 소스 상태

2026-12-05. 내장 확장 0.249.0에 Java Encapsulate Fields, Java Show Bytecode, DataGrip Smart Keys의 범위 제한 경로를 추가했다. [Encapsulate Fields](java-encapsulate-fields-source-098.md)는 Refactor 메뉴에서 필드·접근자·가시성을 선택하고 JDT가 찾은 참조를 변경 리뷰와 컴파일 검사 뒤 적용한다. 상속이나 복합 쓰기의 의미론을 안전하게 증명하지 못하는 경우는 중단한다. [Show Bytecode](java-bytecode-viewer-source-098.md)는 View 메뉴와 하단 Bytecode 도구창에서 검증된 로컬 클래스 파일을 독립 JDK `javap`로 읽고, 다른 파일의 조회 실패 시 이전 결과임을 표시한다. [DataGrip Smart Keys](datagrip-smart-keys-source-098.md)는 Settings → Editor → General에서 괄호·따옴표 자동 닫기와 선택 영역 둘러싸기의 실제 편집기 설정 세 가지를 Apply/Cancel에 연결한다. 원본 제품의 나머지 옵션과 팝업·도구창 배치는 각 문서에 남은 범위로 기록했다.

수정 뒤 집중 시험은 실제 JDT LS 참조 조회와 JDK 컴파일을 포함한 Encapsulate Fields·Bytecode Viewer **15/15**, 통합 Workbench·Bytecode Viewer **271/271**이 통과했다. 전체 오프라인 시험은 **3,751개 중 3,434개 통과·317개 환경 조건으로 건너뜀·실패 0개**다. 확장 빌드와 41개 파일 VSIX 내용·CRC 검사 및 [Windows 격리 설치 후보](desktop-0980-package-candidate-20261205.md)의 파일 무결성 검사도 통과했다. 공개 커밋 `93c7032f`의 GitHub Actions 8개도 모두 통과했다. 이 주기에는 원본·설치본 GUI 입력과 실제 DB 서버 시험을 새로 수행하지 않았다.

동결된 184개 작업 흐름 중 미확정 138개의 소스 분류는 [P1 50개](p1-workflow-source-triage-096.md)와 [P2/P3 88개](p2-p3-workflow-source-triage-097.md)에 있다. P1은 범위 제한 경로 8·부분 18·전용 경로 미발견 17·호스트 결과 미확인 7개다. P2/P3은 범위 제한 경로 0·부분 27·전용 경로 미발견 41·호스트 결과 미확인 20개다. 이는 설치본 수락이나 전체 제품 완성률이 아니다.

216행 기능표의 현행 집계는 구현 182·부분 16·미구현 6·호스트 제공 12로 유지한다. 이 표는 전체 제품 목록이 아니다. Windows 등록 설치는 0.59.0이다. IntelliJ IDEA·DataGrip 원본과 Rocketbrain 설치본의 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 사용자 잠금 해제 알림 전 새 GUI 입력은 보내지 않았다.
