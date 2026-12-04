# Data Sources and Drivers 별도 창 소스 구현

2026-12-05. 저장된 [DataGrip PostgreSQL 대화창 관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)은 빈 Home의 첫 빠른 행에서 `Tab`→`Enter` 후 별도 996×757 `Data Sources and Drivers` 창을 확인했다. 제목 표시줄 Close 뒤 원래 Home의 연결 목록은 비어 있었다. 이 직접 관찰 범위에 맞춰 Rocketbrain의 기존 중앙 데이터 소스 세션 UI를 Code OSS의 `IAuxiliaryWindowService` 보조 창에 담았다. 원본 제품의 내부 구현이나 자산은 사용하지 않았다.

보조 창은 996×757 기준 크기의 frameless 창이며 기존 HTML 제목·Close 버튼, Data Sources 목록, General·Options·SSH/SSL·Schemas·Advanced, Test Connection, OK·Cancel·Apply를 재사용한다. 주 창은 대화창이 열려 있는 동안 dim/inert 상태로 두고, 창이 끝나면 이전 초점을 복구한다. `sessionId`와 `dialogAction`은 기존 그대로라 초안 저장 시점과 Apply/OK의 검증 경로는 바뀌지 않는다. Close·Cancel·운영체제 창 닫기는 `cancel`을 보낸 뒤 창을 닫고, 보조 창 열기 실패도 같은 세션을 취소한다. Test/Apply 중 OS 닫기는 Code OSS의 `onBeforeUnload.veto`로 거부하며, 강제 unload가 진행되면 작업 완료 후 미확정 초안을 취소한다.

검증은 `test/desktop-workbench.test.js`의 기존 전체 경로와 새 창 열림·닫힘, 처리 중 veto, 강제 unload, 창 열기 실패 테스트를 통과했다. `desktop/patch-workbench.cjs`의 `compiledRegistration()`으로 변경된 TypeScript/CSS를 실제 삽입 문자열로 컴파일했고, 원본 SHA가 일치하는 Code OSS 번들의 격리 사본에 패키징 시 쓰는 `patchCompiledWorkbench`를 적용했다. 원본 번들 SHA-256 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`에서 패치 결과 SHA-256 `50ce8ccbba9549bf859f821ac950fbbe30be1ed77d92269466e8fbd3029e5d91`가 생성됐다. 이 작업은 앱 UI에 입력하지 않았다.

남은 수락: 원본의 Cancel·OK·Apply와 창 전환, Alt+Tab, 창 크기·위치, 재열기, 작업 중 OS 닫기 결과를 같은 입력으로 관찰하고 Rocketbrain 설치본에서 대조해야 한다. Code OSS 보조 창 API에는 부모 창 지정이나 진짜 OS modal 옵션이 없어, 현재 주 창 차단은 DOM dim/inert 방식이다. 이 차이의 사용자 체감 동등성은 검증되지 않았다. 원본에서 Escape 메시지가 게시됐으나 대화창이 닫히지 않은 기록은 입력 전달 자체가 확정되지 않아 Escape 동작의 동등성 근거로 사용하지 않았다.
