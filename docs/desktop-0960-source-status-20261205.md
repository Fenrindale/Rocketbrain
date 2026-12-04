# Desktop 0.96.0 소스 상태

후속 [0.96.1 Windows CI 수정](desktop-0961-source-status-20261205.md)이 있다. 0.96.0 공개 CI는 8개 가운데 7개 통과, Windows 오프라인 시험 실패였다.

2026-12-05. 내장 확장 0.247.0. Java 추가 자동완성 후보의 Enter·Tab 편집을 구분했고, `File > New Projects Setup > Settings for New Projects`를 별도 설정 범위로 연결했다. 새 프로젝트 화면은 저장된 디렉터리·빌드 시스템·Gradle DSL·GroupId·Git 초기화·샘플 코드 기본값을 읽는다. [자동완성 범위](java-completion-acceptance-source-proof-096.md) · [새 프로젝트 설정 범위](idea-new-project-settings-096.md)

DataGrip Database Output에 보조 창 `View Mode > Window`와 실행 뒤 포커스 설정을 연결했다. 편집 초안은 창 닫기·재열기·도킹 전환을 거쳐 보존하고, 재연결 뒤 오래된 초안 제출은 차단한다. DataGrip 프로젝트 분석은 실제 로컬 SQL/DDL 파일의 스캔·구문 수를 Processes에 표시하고 분석 단계 일시 정지·재개, Files 제외, 재시작 경로를 제공한다. 이들은 제한된 소스 구현이며 원본 창의 배치·포커스와 전체 DataGrip 분석 범위를 증명하지 않는다. [결과 창 범위](datagrip-result-window-host-096.md) · [프로젝트 분석 범위](datagrip-project-analysis-source-096.md)

[작업 흐름 전수조사](workflow-census-delta-096.md)는 고정 184개 중 화면 연결 22개, 작업 흐름 수준 소스 근거 24개, 누락 또는 불명확 138개를 기록한다. 이 가운데 P1 50개를 [소스 재대조](p1-workflow-source-triage-096.md)해 제한적 경로 3개, 부분 경로 18개, 전용 경로 미발견 21개, 호스트 확인 필요 8개로 구분했다. 216행 기능표는 전체 제품 목록이 아니다. 최신 비공개 Enterprise Gradle 사본의 헤드리스 JDT는 16개 Java 소스 루트를 인식하고 같은 루트 안의 메서드 선언을 찾았다. 한 재실행에서 프로젝트 발견 시간 초과가 있었으며 모듈 간 이동과 설치본 Ctrl+클릭은 확인되지 않았다. [Java 검증 범위](enterprise-gradle-navigation-check-096.md)

관련 통합 소스 시험과 확장 빌드가 통과했고 VSIX 41개 파일의 내용·ZIP CRC와 [격리 설치 후보](desktop-0960-package-candidate-20261205.md)의 해시를 검사했다. 216행 집계는 구현 **182**, 부분 **16**, 미구현 **6**, 호스트 제공 **12**다. Windows 등록 설치는 **0.59.0**이고, 잠금 해제 알림 전 원본·Rocketbrain에 새 입력을 보내지 않았다. 동일 조건 설치본 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.
