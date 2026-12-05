# DataGrip Data Editor and Viewer 행별 요구 후보

2026-12-05. 저장된 [DataGrip 2026.3 공식 UI Reference 라벨 목록](datagrip-ui-reference-controls-20261203.json)의 `Data Editor and Viewer` 페이지에서 표 행 **34개**를 [행별 원장](datagrip-data-editor-viewer-control-requirements-20261205.json)으로 분리했다. `DG-DV-001`부터 `DG-DV-034`까지의 ID는 이 저장된 페이지의 표 순서에 고정된다. 각 행은 공식 페이지 URL·해시, 섹션, 라벨, 현재 Settings 폼의 대응 후보, 원본·Rocketbrain 설치본 관찰 상태와 일곱 비교 관문을 보존한다.

공식 표의 첫 열 라벨만 수집된 상태다. 행이 실제 조작 가능한 컨트롤인지, 기본값·조건·동작이 무엇인지는 원본 앱 입력으로 확인하지 않았다. 현재 소스의 `Settings > Database > Data Editor and Viewer` 폼에는 `Page size`, `Filter history size`, `Enable local filter by default`, `Sort via ORDER BY` 네 설정이 있다. `DG-DV-001`·`003`·`011`·`025`와 이 설정은 **대응 후보**로만 기록했다. 나머지 30행은 이 Settings 폼에 연결된 필드를 찾지 못했다. 다른 소스 경로의 기능 부재를 뜻하지 않는다.

후보 행의 일곱 관문은 **0/238 수락**이고 정식 P0 화면 분모 **322관문에 더하지 않는다**. Windows 잠금 해제 알림 뒤 Craft Anything CLI로 원본 페이지의 실제 위치·컨트롤·선택 가능 조건·적용·취소·오류·결과·재시작을 관찰한다. 같은 데이터와 설정을 격리 Rocketbrain 설치본에서 재생해 행별로 판정한다. 그 전에는 공식 문서 라벨을 원본 화면 관찰이나 설치본 기능 구현으로 승격하지 않는다.

원장 검사는 `node scripts/check-data-editor-viewer-control-ledger-099.mjs`다. 공식 라벨 34개와 현재 Settings 폼의 네 설정 경로가 달라지면 원장을 다시 검토하도록 실패한다. [0.100 소스 변경](datagrip-data-editor-viewer-defaults-100.md)은 새 그리드의 로컬 필터·정렬 기본값과 현재 결과 뷰의 조건 이력 상한을 실제 런타임에 연결한다. 원본·설치본 쌍 수락은 아직 없다.

2026-12-06 [전체 데이터 편집 경로 대조](datagrip-data-editor-viewer-repo-audit-124.md)는 공식 페이지의 설명 열도 검토하고 34행을 소스의 설정·그리드·탐색 경로에 다시 대조했다. 페이지 탐색 위치 구현을 반영한 소스 판정은 설정과 제한된 런타임 연결 5행, 관련 동작만 있는 5행, 검토한 경로에서 대응이 없는 24행이다. 이 분류는 설치본 관문 수락을 바꾸지 않는다.
