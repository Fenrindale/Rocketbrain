# Desktop 0.89.0 소스 상태

2026-12-05. 내장 확장은 0.240.0이다. [DataGrip 2026.3 Output and Results의 선택 파일 설정](datagrip-output-selected-file-source-097.md)을 실제 Database Output 결과·출력 클라이언트 선택에 연결했다. 체크하면 다른 SQL 콘솔의 백그라운드 쿼리가 끝나도 현재 선택한 파일의 출력이 유지되고, 해제하면 완료한 콘솔로 전환한다. Settings Apply·Cancel·재열기, 수동 클라이언트 선택과 `All clients` 동작을 소스 시험했다. 원본 DataGrip의 체크 기본값과 실제 설치본의 창·포커스 동작은 아직 관찰하지 않았다.

0.88 소스의 [가시적 컨트롤 감사](ui-control-route-audit-097.md)에는 비활성·누락 진입점 15개를 선택해 기록했다. 이 수치는 전체 UI 버튼의 분모가 아니다. 특히 DataGrip 결과 위치, PostgreSQL 인증, 빈 Home의 Help·Tour, Cloud·원격 Demo, IntelliJ Advanced Settings와 분석 Pause·캐시 무효화의 실제 흐름이 남아 있다.

결과 화면·Workbench·Database Explorer의 집중 통합 소스 시험 **315/315 통과**, 확장 빌드 통과. [0.89 격리 설치 후보](desktop-0890-package-candidate-20261205.md)의 VSIX 41개 파일과 설치본 Workbench·내장 확장 해시가 빌드·포장 영수증과 일치한다. 216행 기능표는 소스 기준 구현 196·부분 8·호스트 제공 12행이며 원본·설치본 동등성 완료를 뜻하지 않는다.

현재 Windows 등록 설치는 0.59.0이다. 0.89.0은 격리 후보로만 설치했으며 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 새 입력은 잠금 해제 알림 전 수행하지 않았다. 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 사용자 보고 Ctrl+클릭 실패의 원인은 아직 확정되지 않았다.

후속 [클린룸 CLI 쌍 관찰 절차](clean-room-cli-paired-observation.md)는 정확한 프로세스·창·입력 조건에서 Before/After 픽셀과 Craft UI 트리를 묶고 사람의 검토 전에는 항상 미수락으로 남긴다. 합성 시험 9/9가 통과했지만 원본·설치본 제품 입력은 아직 0건이다. 이 절차는 0.89 설치 파일의 기능 변경이 아니라 다음 검증을 위한 별도 스크립트다.
