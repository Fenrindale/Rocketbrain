# Desktop 0.91.0 소스 상태

2026-12-05. 내장 확장 0.242.0. [DataGrip 편집기 내부 결과](datagrip-in-editor-results-source-099.md)는 실행한 SQL 아래에 선택 결과 하나를 놓는다. 파일·세션 전환에서 그리드 초안을 보존하고 Database Output은 로그 전용으로 둔다. 연결 대기 중 탭 전환으로 먼저 일반 패널에 생긴 미완료 결과가 있으면 인라인 전환을 미룬다. 복수 결과의 동시 세로 표시, 파일별 전환, 독립 로그 창과 보조 창 간 초안 이동은 아직 없다.

[Enterprise 가져오기 감사](enterprise-import-static-audit-090.md)에서 재현한 접근 불가 하위 모듈을 위해 [Clone submodules 선택지](enterprise-submodule-option-source-090.md)를 URL·계정 복제 화면에 추가했다. 기본 선택은 유지되며 끄면 부모 저장소만 복제한다. 이는 사용자 Enterprise 저장소의 실패 원인 확정이나 원본 IntelliJ의 복제 화면과 동등성 검증이 아니다. [Java Ctrl+클릭 정적 감사](java-ctrl-click-090-static-audit.md)는 등록 0.59 설치본과 새 격리 후보의 차이를 기록했다. 사용자가 겪은 전면 실패 원인은 미확정이다.

통합 소스 시험 **319/319**와 확장 빌드가 통과했다. 216행 기능표는 구현 **182**, 부분 **16**, 미구현 **6**, 호스트 제공 **12**다. [0.91 격리 설치 후보](desktop-0910-package-candidate-20261205.md)의 VSIX 41개 파일·ZIP CRC, 설치 파일과 격리 설치본 해시는 영수증과 일치한다. Windows 등록 설치는 0.59.0으로 유지했다.

원본 IntelliJ·DataGrip과 0.91 설치본에 같은 키·마우스 입력을 보내는 시험은 사용자 잠금 해제 알림 전 수행하지 않았다. 현재 수락은 화면 **0/322**, DB 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 공개 Maven 표본과 [Craft Anything CLI 쌍 관찰 절차](clean-room-cli-paired-observation.md)는 준비돼 있으나 실제 입력 결과는 없다.
