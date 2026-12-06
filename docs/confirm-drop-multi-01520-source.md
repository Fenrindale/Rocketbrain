# Confirm Drop 다중 선택: 0.152 소스 후보

2026-12-06. [DataGrip 2026.3 Confirm Drop](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html)은 선택한 객체들에 대한 SQL 문장을 한 Preview에서 검토한 뒤 OK로 실행하거나 콘솔로 옮기는 흐름을 설명한다. Rocketbrain Database Explorer에는 이미 다중 선택이 있었지만 기존 Confirm Drop은 활성 객체 한 개만 받았다.

이번 소스는 **현재 MySQL/MariaDB 데이터 소스의 같은 스키마에 있는 테이블·뷰 2~16개**를 선택한 경우 Confirm Drop에 한 번 전달한다. 우클릭한 객체가 현재 선택 집합 밖에 있으면 기존 단일 객체 경로를 사용한다. 각 객체의 연결·저장 버전·카탈로그 상태·객체 메타데이터를 확인하고, 확인창을 연 뒤 선택이 바뀌어도 실행하지 않는다. SQL Preview에는 객체별 `DROP TABLE` 또는 `DROP VIEW` 한 문장이 선택 순서대로 들어간다. 편집된 Preview는 같은 순서의 동일 객체만 제거하는지 다시 파싱한다. 주석, 추가 문장, 다른 대상, 중복 선택, 혼합 데이터 소스는 거부한다.

**Cancel**은 DDL을 보내지 않는다. **Open query in console**은 빈 새 콘솔에 검증된 문장을 삽입하고 실행하지 않는다. **OK**는 각 문장 앞에서 선택·연결을 다시 확인하고 서버에서 종류가 같은 객체인지 확인한 뒤 순서대로 실행한다. MySQL/MariaDB의 DDL은 묶음 전체를 원자적으로 되돌릴 수 없으므로 중간 실패나 선택 변경 뒤에는 다음 문장을 보내지 않고 메타데이터를 다시 읽는다. 일부만 사라진 경우 `partial`, 확인할 수 없는 경우 `unknown`으로 보고하며 전체 성공으로 표시하지 않는다. 단일 객체의 기존 경로는 그대로 유지한다.

집중 소스 시험은 SQL 생성·편집 검증, 선택 변경 중단, Cancel·콘솔·OK 분기, 단일 객체 회귀를 확인했다. 확장 빌드도 통과했다. 별도 **소유권 표식이 있는 일회용 서버**에서 MariaDB 11.4.8과 Oracle MySQL 8.4.13 각각 `executeDropBatch`와 `MysqlService.dropCatalogObject` 경로, 이어 실제 `database.applyCatalogDropBatch` 경로로 소유한 뷰·테이블을 삭제한 뒤 독립 연결로 부재를 확인했다. 첫 문장 뒤 중단했을 때 다음 테이블이 남는 것도 확인했다. 두 시험 인스턴스는 종료 후 제거됐다. 이번 시험은 실제 IntelliJ/DataGrip 화면이나 Rocketbrain 설치본의 메뉴·키·팝업 입력이 아니다. `CASCADE`, 자동 자격 부여의 다중 스키마 중복 이름 판단, 재포맷, 다른 객체 종류·공급자와 설치본 UI 동등성은 남아 있다.
