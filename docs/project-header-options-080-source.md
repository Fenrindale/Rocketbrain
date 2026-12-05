# Project 헤더 Options 상위 메뉴 연결

2026-12-03 IntelliJ IDEA 2026.3 격리 관찰에서 Project 헤더의 `…`에는 `Behavior`, `Appearance`, `Sort By`, `Edit Scopes`, `Speed Search`, `Group Tabs`, `View Mode`, `Move to`, `Resize`, `Remove from Sidebar`, `Help`가 이 순서로 보였다. 근거는 [직접 관찰 기록](idea-view-settings-cli-followup-20261203.md)의 `25-project-header-options`다. 다섯 View Mode 항목과 분리 창 결과는 [후속 관찰](idea-project-view-mode-direct-observation-20261203.md)에 있다.

Rocketbrain Project 헤더 Options의 상단에 `Behavior`, `Appearance`, `Sort By`를 관찰 순서대로 추가하고 기존 `Group Tabs`, `View Mode`, `Move to`를 뒤에 유지했다. 세 새 행은 이미 있던 Project 옵션 선택 명령을 각각 해당 Rocketbrain 옵션으로 제한해 호출한다. `Behavior`는 미리보기 탭·한 번 클릭 열기·열린 파일 자동 선택, `Appearance`는 모듈·제외 파일·패키지 표시·파일 세부 정보·폴더 정렬, `Sort By`는 기존 네 정렬 방식이다. 선택 완료 후 기존 작업공간 저장 경로를 쓰며 취소는 값을 바꾸지 않는다. 범주를 지정하지 않은 기존 명령의 선택 목록도 유지한다.

원본의 `Behavior`, `Appearance`, `Sort By` 아래 항목 배치와 선택 방식은 직접 관찰되지 않았다. 현재 Rocketbrain은 상위 행에서 해당 선택 목록을 열지만, 원본과 같은 팝업 계층·위치라고 판정하지 않는다. `Edit Scopes`, `Speed Search`, `Resize`, `Remove from Sidebar`, `Help`의 실제 입력 결과도 관찰되지 않아 이번 변경에서 임의의 동작을 붙이지 않았다. Windows 잠금 해제 통지 전이므로 원본과 Rocketbrain 설치본의 같은 입력 대조는 진행하지 않았다.
