# 0.81 저장된 원본 UI 관찰 범위

2026-12-04, Craft Anything CLI 0.6.1을 `--clean-room`으로 실행해 보존된 `.cany` 보고서를 조회하고, 기존 관찰 문서와 로컬 원본 화면을 대조했다. 이번 작업에서는 IntelliJ·DataGrip·Rocketbrain에 입력하지 않았다.

## DataGrip 데이터 소스의 `N of M`

원본 DataGrip 2026.3 화면 `research/captures/datagrip-live-pair-0420/f4-rb-pair-table/after-0.png`(SHA-256 `1eec3357ffa4c6cc8d535e2d78c65f81ea00d07e9908a62cba31bc01f900fe09`)에서 `1 of 3`은 데이터 소스 **이름 바로 다음**의 작은 배지다. 행의 맨 오른쪽 끝에 붙은 버튼이 아니다. 파란 도움말 화살표가 배지를 가리키며 `Click here to display other schemas`라고 안내한다. [기존 화면 대조](datagrip-explorer-paired-screen-gap-20261203.md)와 같은 근거다.

이 정지 화면은 배지의 위치와 안내 문구를 증명하지만 실제 클릭 뒤 팝업, 선택·취소·포커스·재시작 결과를 증명하지 않는다. 보존된 `datagrip-live-pair-0420` 입력 결과에서 `select-schema-key`는 배지 클릭이 아니라 `Down` 키였고 배지 위치의 클릭 기록도 찾지 못했다. 이번 관찰로 `DG-017`의 동일 입력 수락 수를 올리지 않는다.

## IntelliJ Project 헤더 Options

[기존 Craft CLI 관찰 기록](idea-view-settings-cli-followup-20261203.md)은 Project 헤더 `…`의 상위 행을 `Behavior`, `Appearance`, `Sort By`, `Edit Scopes`, `Speed Search`, `Group Tabs`, `View Mode`, `Move to`, `Resize`, `Remove from Sidebar`, `Help` 순서로 남겼다. `Group Tabs`의 체크와 `View Mode`의 다섯 항목은 별도 기록에 있다. 이 기록은 `Edit Scopes`, `Speed Search`, `Resize`, `Remove from Sidebar`, `Help`의 하위 화면이나 클릭 결과를 포함하지 않는다.

기록이 지정한 `research/captures/idea-view-settings-20261203/evidence/25-project-header-options/window.png`는 현재 확인한 연구 폴더와 작업 트리에 없다. 보존된 Craft `.cany` 보고서에서도 이 다섯 동작의 후속 입력은 찾지 못했다. 따라서 상위 행 이름 외의 메뉴 계층·결과를 추정해 구현 완료로 기록하지 않는다.

잠금 해제 통지 뒤에는 원본에서 `N of M` 배지의 열림·취소·선택 반영과 다섯 Project 항목의 열림·Esc·적용·재시작을 Craft CLI로 각각 기록하고, 같은 입력을 Rocketbrain 격리 설치본에 적용해야 한다.
