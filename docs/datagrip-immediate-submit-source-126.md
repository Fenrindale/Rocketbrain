# Data Editor 즉시 제출 소스 범위

2026-12-06. [DataGrip 2026.3 Data Editor and Viewer 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html)의 **Submit changes immediately**는 변경을 즉시 제출하는 선택지다. [제출 설명](https://www.jetbrains.com/help/datagrip/2026.3/submitting-and-reverting-changes.html)은 기본적으로 셀 변경을 로컬에 두고 `Ctrl+Enter`로 제출하며, Auto와 Manual 트랜잭션 모드를 구분한다.

Rocketbrain은 Settings > Database > Data Editor and Viewer에 기본 꺼짐 설정을 추가했다. 설정을 켜고 **기존 로컬 초안이 없는 단일 셀 값 또는 SQL 식 편집을 완료하면** 변경 복구용 초안을 먼저 기록한 뒤 기존 `submitChanges` 서버 검토·적용 경로를 한 번 호출한다. Tx:Auto에서는 적용이 커밋되고, Tx:Manual에서는 서버에 제출되지만 별도 Commit 또는 Roll Back이 필요하다. 서버 오류가 나면 로컬 초안을 유지하고 오류를 보여 준다. 설정을 켤 때 이미 남아 있던 초안은 자동 제출하지 않는다.

새 행 추가·행 삭제·다중 셀 변경·붙여넣기·가져오기에는 자동 제출을 연결하지 않았다. 원본의 해당 동작과 설치본 UI 위치, 오류·충돌 흐름은 같은 입력으로 관찰하지 않았다. `test/data-editor-submit-immediately.test.js`는 설정 변경 전후 초안, 제출 요청 한 번, 복구 초안이 제출 요청보다 먼저 전달되는 것과 알려진 서버 오류 뒤 명시적 초안 폐기·새 편집 시 자동 제출이 복구되는 것을 헤드리스 그리드에서 확인한다. 결과가 불확실한 쓰기는 이 복구 경로에서 자동 재시도하지 않는다. 이 소스 시험은 원본·설치본 동등성 수락이 아니다.
