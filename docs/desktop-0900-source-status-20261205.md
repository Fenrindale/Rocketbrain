# Desktop 0.90.0 소스 상태

2026-12-05. 내장 확장 0.241.0. IntelliJ [Advanced Settings의 편집기 탭 더블클릭 옵션](advanced-settings-editor-tab-098.md)은 설정 Apply·Cancel·재시작 뒤 보존과 도구창 숨김·복원 명령에 연결했다. [Invalidate Caches…](cache-invalidation-099.md)는 취소·재시작과 현재 로컬 프로젝트의 Rocketbrain Java 인덱스만 재시작 후 무효화하는 경로를 제공한다. 원본 IntelliJ의 모든 프로젝트 캐시와 선택형 Local History·VCS·브라우저 캐시는 포함하지 않는다.

DataGrip [Show results in](datagrip-results-location-source-098.md)은 Services와 Database Output 사이의 실제 결과 뷰 이동·저장·재열기를 연결했다. Editor 내부 결과는 비활성이고, 현재 결과와 실행 로그가 한 웹뷰로 이동하므로 원본의 분리된 로그와 아직 동등하지 않다. [Window 모드 초점 설정](datagrip-output-window-focus-gap-100.md)은 결과 뷰의 Window 모드 자체가 없어 미구현으로 남겼다.

[216행 상태 재판정](desktop-feature-status-reconciliation-099.md)은 현재 Desktop에서 제외한 7행과 부분 동작 7행을 정정했다. 현재는 구현 182·부분 15·미구현 7·호스트 제공 12행이다. 범위 검사는 Workbench와 Java 캐시 **256/256**, Repair IDE **5/5**, 클린룸 CLI 관찰 도구의 합성·감시 시험 **15/15**, 확장 빌드가 통과했다. [0.90 격리 설치 후보](desktop-0900-package-candidate-20261205.md)의 VSIX 41개 파일·ZIP CRC와 설치본 Workbench·내장 확장 파일 해시가 영수증과 일치한다.

Windows 등록 설치는 0.59.0이며 0.90.0은 격리 후보로만 설치했다. 원본 IntelliJ·DataGrip과 최신 설치본의 새 키·마우스 입력은 사용자 잠금 해제 알림 전 수행하지 않았다. 같은 조건 수락은 화면 **0/322**, DB 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 사용자 보고 Java Ctrl+클릭의 전면 실패 원인은 확정되지 않았다. [클린룸 CLI 쌍 관찰 절차](clean-room-cli-paired-observation.md)는 Ctrl을 누른 호버와 클릭을 기록할 수 있도록 준비됐으나 실제 제품에서 아직 실행하지 않았다.
