# DataGrip Repair IDE: 0.81 요구사항 대조

2026-12-04. 대상은 `DG-NEW-REPAIR-IDE`이며 원본 제품의 실제 입력 결과와 Rocketbrain 설치본의 동일 입력 결과는 아직 대조하지 않았다.

DataGrip 2026.3의 [Repair IDE](https://www.jetbrains.com/help/datagrip/2026.3/repair-ide.html)는 Find Action에서 시작해 현재 프로젝트의 파일 시스템 새로고침, 프로젝트 인덱스 재검색, 프로젝트 다시 열기·재동기화, 모든 프로젝트 인덱스를 버리고 현재 프로젝트 재색인하는 순서로 진행한다. 매 단계의 알림에서 종료할 수 있다. Files 도구창에서는 선택한 파일에 처음 두 단계를 적용할 수 있다. [Invalidate Caches](https://www.jetbrains.com/help/datagrip/2026.3/invalidate-caches.html)는 별도 재시작 절차이며 선택한 캐시 삭제는 재시작 후 적용되고 `Just restart`는 삭제하지 않는다.

현재 Rocketbrain의 `rocketbrain.recovery.repairIde`는 `src/java/cache-recovery-vscode.js`에서 **IntelliJ 모드만** 허용하고 Java 작업 공간 인덱스를 대상으로 한다. DataGrip 모드에서는 실패를 반환한다. File 메뉴의 Cache Recovery도 IntelliJ 모드에서만 노출된다. DataGrip의 프로젝트/파일 인덱스 복구, 단계별 알림, 파일별 진입과 재시작 뒤 결과를 구현·검증하기 전까지 이 흐름은 원장상 `missing-or-uncertain`으로 유지한다. 기존 Java 복구의 소스 시험을 DataGrip 지원 근거로 옮기지 않는다.

후속 검수는 Find Action과 Files 도구창에서 각각 시작해 단계별 계속·취소·오류·재시작 결과를 원본과 격리 설치본에 같은 입력으로 대조한다. 캐시 삭제와 Local History 선택은 실제 사용자 데이터에 영향을 주므로 격리 프로필에서만 시험한다.
