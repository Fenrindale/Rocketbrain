# DataGrip UI Reference 행 추적 인덱스

2026-12-05. 저장된 DataGrip 2026.3 [UI Reference 첫 열 라벨 목록](datagrip-ui-reference-controls-20261203.json)의 **141페이지·1,462행 전체**에 [안정 후보 ID](datagrip-ui-reference-row-index-20261205.json)를 붙였다. ID는 공식 페이지 slug와 표·행 위치로 정한다. 각 페이지의 정확한 공식 URL과 HTML SHA-256을 보존하고, 그 아래 행은 표·행 위치로 연결한다. 페이지 배열의 순서가 바뀌어도 같은 페이지·위치의 ID는 유지된다. 공식 페이지 안의 표 위치가 바뀌면 검사기가 재검토를 요구한다.

이 인덱스는 행을 기능이나 실제 컨트롤로 판정하지 않는다. 설명문과 원본 이미지도 복제하지 않는다. 앞서 수동으로 범위를 좁힌 [Data Editor and Viewer 34행](datagrip-data-editor-viewer-control-requirements-20261205.md), [Appearance·Editor Tabs 44행](datagrip-appearance-tabs-control-requirements-20261205.md), [Keymap·Menus and Toolbars 19행](datagrip-keymap-menu-control-requirements-20261205.md)을 정확한 URL·표·행·라벨·섹션·해시로 대조해 기존 후보 ID **97개**와 연결했다. 나머지 **1,365행은 미분류**다. 모든 행의 원본·Rocketbrain 설치본 직접 관찰과 쌍 수락은 미완료다. 기존 P0 화면 **322관문**과 수락 건수에 인덱스 행을 더하지 않는다.

`node scripts/check-datagrip-ui-reference-index-099.mjs`는 전체 1,462행·141페이지, ID 중복, 페이지 URL·해시, 기존 97행 연결, 저장된 인덱스와의 일치를 검사한다. 원본 화면의 실제 컨트롤·조건·팝업·적용/취소·결과·재시작은 Windows 잠금 해제 뒤 Craft Anything CLI로 관찰하고 각 행의 요구사항 여부를 판정한다.
