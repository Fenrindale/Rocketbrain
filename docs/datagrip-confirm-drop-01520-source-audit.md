# DataGrip Confirm Drop: 0.152 소스 재감사

2026-12-06. [DataGrip 2026.3 Confirm Drop](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html)은 Database Explorer의 **Object Actions → Drop…** 또는 `Delete`로 열고, 생성 SQL을 검토·편집한 뒤 **OK**로 실행하거나 **Open query in console**로 옮기는 흐름을 설명한다. 공식 화면 입력과 Rocketbrain 설치본 입력은 Windows 잠금 해제 통보 전이라 실행하지 않았다.

| 공식 흐름 | 현재 Rocketbrain 소스 | 판정 |
| --- | --- | --- |
| 객체 메뉴·`Delete` → Confirm Drop | 테이블·뷰의 두 진입점이 `rocketbrain.db.explorer.drop`으로 모이고 중앙 `rocketbrain.desktop.confirmDropDialog`를 연다. 연결된 쓰기 가능 MySQL/MariaDB 현재 스키마 객체만 받는다. | 제한 범위 구현 |
| SQL Preview 편집, Auto/Never/Always 자격 부여, `IF EXISTS` | 모달에 대상·선택지·편집 가능한 Preview가 있다. 변경된 SQL은 선택 객체 한 개의 `DROP TABLE` 또는 `DROP VIEW`인지 재파싱한다. Auto는 현재 스키마만 다루는 탐색기에서 이름을 생략하는 동작이므로, 원본의 여러 스키마 간 중복 이름 판별과 같다고 보지 않는다. | 제한 범위 구현 |
| Cancel·Open query in console·OK | Cancel은 DDL을 보내지 않는다. 콘솔 선택은 빈 새 콘솔에 SQL을 삽입하고 실행하지 않는다. OK는 연결·선택·카탈로그 버전과 서버의 객체 종류를 다시 확인한 뒤 전용 쓰기 세션에서 실행한다. 완료 후 카탈로그 갱신으로 부재를 확인하지 못하면 성공으로 표시하지 않는다. | 제한 범위 구현 |
| 여러 객체, `DROP CASCADE`, Reformat generated code | 현재 한 테이블 또는 뷰만 검토한다. CASCADE와 재포맷 선택지는 없다. MySQL/MariaDB 외 공급자와 다른 객체 종류도 이 경로에 포함되지 않는다. | 미구현·범위 외 |

따라서 `DG-NEW-DROP-OBJECT`의 **안전한 MySQL/MariaDB 단일 객체 검토 창과 실행·콘솔 분기**는 이미 존재한다. 같은 동작을 중복 구현하지 않았다. 원본과 설치본에서 옵션 위치, 편집·취소·권한 오류·재열기 결과를 같은 입력으로 대조하기 전에는 `pairedAccepted`를 올리지 않는다.

검증 범위: `test/confirm-drop.test.js`는 생성 SQL과 수정 SQL의 대상 제한을, `test/database-explorer-context.test.js`는 메뉴·Delete와 Cancel/콘솔의 비실행을, `test/desktop-workbench.test.js`는 모달 Preview와 세 버튼을 시험한다. 과거 [0.71 실서버 시험](confirm-drop-071-live.md)은 별도 일회용 MySQL/MariaDB 객체의 실행 경로를 확인했다. 이번 감사에서는 실제 DB에 DROP을 보내지 않았다.
