# Data Editor and Viewer 기본값 소스 경로

2026-12-05. DataGrip 2026.3 [공식 설정 문서](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html)의 `Filter history size`, `Enable local filter by default`, `Sort via ORDER BY` 설명을 현재 결과 그리드의 세 동작과 대조했다. 문서 본문은 로컬 캐시의 해시 `4aa11dd3baf87fbe2cf3e4529bfafa5d1ff4962274025449a33d2d4148e7305e`로 고정했다. 원본 앱 설정 화면은 이 변경 중 조작하지 않았다.

`Settings > Database > Data Editor and Viewer`에 세 필드를 추가했다. Apply/OK는 기존 설정 저장 경로를 사용하고 Cancel은 반영하지 않는다. `Filter history size`는 현재 결과 뷰의 테이블별 WHERE·ORDER BY 최근 조건을 각각 0–100개로 제한하고, 0으로 바꾸면 저장된 목록을 비운다. 값 변경은 현재 뷰에 전달돼 목록을 축소한다. 새 결과 그리드의 로컬 필터 기본 켜짐 상태와 테이블 헤더의 서버 ORDER BY·로드된 행의 로컬 정렬 기본값도 설정에서 전달한다. 이미 열린 그리드에서 사용자가 선택한 필터·정렬 상태는 이후 설정 변경으로 덮어쓰지 않는다.

기존 `Page size`를 포함해 [34행 후보 원장](datagrip-data-editor-viewer-control-requirements-20261205.md)의 네 행에 제한된 소스 경로가 있다. 나머지 30행은 해당 Settings 폼에 연결되지 않았다. 이력은 현재 결과 Webview의 상태에 저장되므로 원본의 앱 재시작 보존과 동일하다고 단정하지 않는다. MySQL/MariaDB 실제 서버의 그리드 설정 입력, 원본의 필드 위치·옵션·기본값, Rocketbrain 설치본의 Apply/Cancel/재시작 동작은 아직 검증하지 않았다. 같은 조건 수락은 0/238 후보 관문 그대로다.

네 설정은 프로젝트 창 단위로 읽고 적용한다. 다중 루트 작업 공간의 폴더별 값은 결과 뷰가 구분하지 않으므로 설정 선언도 `window` 범위로 맞췄다. 폴더마다 다른 기본값이 필요한 사용 사례는 별도 구현과 검증이 필요하다.
