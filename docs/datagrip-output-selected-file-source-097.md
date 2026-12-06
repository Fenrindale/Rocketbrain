# DataGrip 출력 패널의 선택 파일 유지

2026-12-05. [DataGrip 2026.3 Output and Results](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)의 `Activate the output pane only for the selected file` 항목을 `Settings > Database > Query Execution > Output and Results`에 연결했다. 체크하면 다른 SQL 콘솔의 쿼리가 완료돼도 현재 선택한 콘솔의 출력이 유지된다. 해제하면 완료한 콘솔이 Database Output 클라이언트 선택에 나타난다. `All clients`나 수동으로 고른 클라이언트도 완료한 콘솔로 바뀐다. 새 설정의 기본 체크는 기존 Rocketbrain의 완료 시 파일 추적 동작을 유지하기 위한 값이며, 원본 DataGrip 기본값을 확인한 결과는 아니다.

SQL 실행 시작 시 현재 편집기와 다른 파일의 백그라운드 쿼리가 클라이언트 선택이나 결과 탭을 먼저 빼앗지 않도록 했다. 결과 기록과 수동 Database Output 진입은 유지한다. Settings에서 Cancel은 적용하지 않고 Apply는 저장하며 새 Workbench에서 저장값을 다시 읽는다.

소스 시험은 두 콘솔의 실행이 겹칠 때 체크/해제 후 완료 순서, 명시적으로 고른 클라이언트와 `All clients`에서의 전환, 실제 결과 웹뷰 드롭다운, Settings Apply/Cancel·새 Workbench 복원을 확인한다. 이 시험은 클린룸 원본이나 설치본의 실제 입력 검증이 아니다. 원본의 체크 기본값, 동시 실행 시 팝업·포커스·위치와 Rocketbrain 설치본의 동일 조건 결과는 잠금 해제 알림 후 대조해야 한다.
