# SQLite 중앙 테이블 소스 후보

## 기준과 구현 범위

[DataGrip 2026.3 SQLite 안내](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html)는 Data Sources and Drivers에서 파일 연결을 저장하고, Database Explorer에서 소스를 연 뒤 F4로 콘솔을 열거나 객체를 열어 중앙 Data Editor로 이동하는 흐름을 설명한다. 이 문서는 공개 동작 설명과 Rocketbrain 소스를 대조한 기록이다. 원본 제품의 코드·자산은 사용하지 않았다.

기존 Rocketbrain은 중앙 창의 SQLite Default/File Test·Apply와 저장 프로필, 읽기 전용 파일 스냅샷, 탐색기 객체 목록, SQL 콘솔을 제공했다. 하지만 저장된 테이블·뷰를 누르면 스키마 설명 문서만 열렸다. 탐색기에 선택한 SQLite 소스와 객체를 F4로 여는 경로도 없었다.

이번 소스 후보는 저장된 테이블·뷰를 공통 중앙 데이터 탭에 연결했다. 객체 이름은 SQLite 식별자로 인용하고, 현재 프로필 revision·파일·스냅샷 SHA-256·카탈로그 순서를 확인한 뒤 최대 500행을 읽는다. 실제 쿼리를 501행으로 제한하여 워커가 501번째 행을 통해 잘림 여부를 판정한다. 탭의 Refresh에서도 다시 확인하므로 바뀐 프로필이나 스냅샷의 이전 탭은 오류를 표시한다. 탐색기에서 F4를 누르면 SQLite 소스는 기본 SQL 콘솔, 테이블·뷰는 해당 중앙 탭으로 이동한다. 조회는 기존 SQLite 워커의 읽기 전용 SQL 검사와 스냅샷을 이용한다.

## 검증

- `node --test test/sqlite-object-data.test.js test/sqlite-profile-tree.test.js test/sqlite-dialog-adapter.test.js test/sqlite-file.test.js test/provider-toolbar-availability.test.js test/postgresql-central-tab-ui.test.js`: 14개 통과. 소유한 실제 SQLite 파일의 테이블·뷰 조회, 인용된 객체 이름, 원본 파일 해시 보존, 바뀐 프로필·스냅샷 거절, 중앙 창 저장 후 탐색기 객체 명령과 F4 경로를 확인했다.
- `node scripts/build.js`: 성공. 공통 중앙 탭 API와 SQLite 호출부를 함께 번들했다.

## 남은 조건

중앙 SQLite 탭은 읽기 전용이다. 기존의 별도 한 셀 검토·적용 기능은 중앙 탭의 셀 편집 UI와 연결되지 않았다. 새 파일 생성, WAL 파일, URL only, 추가 스키마, 가상 테이블의 중앙 데이터 탭은 여전히 범위 밖이다. 원본 DataGrip과 Rocketbrain 설치본의 같은 파일·같은 입력·같은 화면 결과를 아직 비교하지 않았다. Windows 잠금 해제 알림 뒤 실제 화면을 입력 검사할 때까지 기능·화면·공급자 관문을 완료로 올리지 않는다.
