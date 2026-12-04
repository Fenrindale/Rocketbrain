# Desktop 0.82.0 소스 상태

2026-12-04. 내장 확장은 **0.233.0**이다. 이번 소스 후보는 중앙 Data Sources and Drivers에 HSQLDB의 제한된 연결 경로를 추가했다. 기존 로컬 파일 Embedded와 로컬 HSQL 프로토콜 서버 Remote default를 대상으로 Test→Apply→Connect→Explorer→읽기 전용 Query Console·Results를 확인했다. In-memory, URL only, 새 데이터베이스 생성과 외부 서버 연결은 범위 밖이다. 일회용 공식 HSQLDB 2.7.4 드라이버로 로컬 파일과 서버 시험 2건, 대화상자·탐색기·Workbench 소스 시험 288건이 통과했다. 자세한 범위는 [HSQLDB 소스 기록](datagrip-hsqldb-082-source-status.md)에 있다.

[공급자 원장](datagrip-provider-source-matrix-082.json)의 공식 51계열 중 중앙 연결 경로는 **9**, 별도 경로만 있는 계열은 **1**, 공급자별 경로가 없는 계열은 **41**이다. 범용 JDBC를 41계열의 공급자별 구현으로 세지 않는다. [추가 작업 흐름 원장](workflow-screen-traceability-050.json)의 184개 중 선택 화면 연결은 **22**, 제한적 직접 소스 근거만 있는 것은 **24**, 미확정은 **138**이다. 이 분류는 기능 완료나 원본 동등성 판정이 아니다. DataGrip P2 미확정 27개는 [별도 감사](workflow-p2-source-audit-082.md)에서 직접 구현 근거 0개로 정리했다.

[Enterprise 프로젝트 가져오기와 Java Ctrl+클릭 감사](enterprise-import-ctrl-click-gap-082.md)는 현재 사용자 실패 경로를 확정하지 않은 상태에서 인증 진입 분리, 복제 뒤 가져오기 완료 미확인, 설치본 버전 차이를 기록했다.

[0.82 격리 설치 후보](desktop-0820-package-candidate-20261204.md)의 VSIX·설치 파일·설치된 Workbench와 내장 확장 해시를 확인했다. 직전 0.81 커밋의 [Public source checks](https://github.com/Fenrindale/Rocketbrain/actions/runs/47347056024)는 실패했다. 0.82 첫 [CI 실행](https://github.com/Fenrindale/Rocketbrain/actions/runs/47353104714)은 새 공급자 원장 생성 스크립트를 공개 경로 허용 목록에 빠뜨려 시작 단계에서 실패했다. 허용 목록을 수정한 뒤 [후속 공개 CI](https://github.com/Fenrindale/Rocketbrain/actions/runs/47353537728)의 Windows 오프라인 3,605건은 3,266건 통과·339건 건너뜀·실패 0건이었고, 같은 커밋의 공개 CI 8개 작업이 모두 통과했다. 원본·Rocketbrain 설치본에 같은 마우스·키 입력을 넣어 수락한 관문은 선택 P0 화면 **0/322**, DB 공급자 연결 **0/357**이다. Windows 잠금 해제 통지가 없어 Craft Anything CLI의 저장 기록 외에 원본·설치본 화면 입력은 하지 않았다.
