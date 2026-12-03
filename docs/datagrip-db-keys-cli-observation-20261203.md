# DataGrip DB 탐색기 키 입력 관찰 (2026-12-03)

DataGrip 2026.3의 **새 격리 프로필**에서 `Import Settings`를 건너뛰고 `default` 프로젝트를 열었다. Craft Anything CLI 0.6.1 `--clean-room --allow-run runtime-ui-read`로 각 단계의 창·UI 트리를 읽고, 별도 CLI 입력 도구가 정확한 실행 경로·PID·창 소유를 확인한 뒤 키와 클릭을 보냈다. 각 단계의 원본 PNG, UI 트리, 입력 기록은 Git에서 제외한 `research/captures/datagrip-dbkeys-20261203/`에 있다. 원본 실행 파일의 코드·자산은 읽지 않았다.

자체 소유한 로컬 MySQL 8.4.13 일회용 서버에 `RB Keymap Fixture` 데이터 소스를 만들었다. 연결 창의 Test Connection은 **Succeeded**, ping 32 ms를 표시했고, 탐색기에 `rocketbrain_fixture` 스키마와 `tables 7`이 보였다. 기존 사용자 프로젝트·DB·계정·서버는 사용하지 않았다. 화면의 `<hidden>` 표시는 비밀번호 값이나 복제 저장 여부의 증거가 아니다.

| 선택·입력 | 직접 본 결과 | 원본 기록 |
| --- | --- | --- |
| 소스, `Ctrl+Shift+F5` Force Refresh | 외부 시험 CLI로 `rb_force_refresh_probe` 테이블을 만든 뒤에도 탐색기는 `tables 7`을 표시했다. 소스를 선택하고 키를 누르자 하위 트리가 접혔다. 다시 펼치니 `tables 8`과 새 테이블이 나타났다. | `before-force-probe/`, `key-force-probe/`, `force-expand-tables/` |
| `people` 테이블, `Ctrl+Alt+Shift+G` DDL 복사 | 클립보드에 `create table rocketbrain_fixture.people`와 `create index`가 포함된 **1,108자** SQL이 생겼다. SHA-256 `b6010c84ed506e3e66d4beac40f3e408b7eda0b8c3677b3b9b25f3a50c273f0b`. 보조 CLI가 이전 클립보드 데이터를 복원했다. | `key-ddl-clipboard-table/fixture-ddl.txt`, `result.json` |
| 소스, `Ctrl+Alt+Shift+G` DDL 복사 | 클립보드에 루트 설명 주석·권한 `grant`·테이블 정의 8개가 포함된 **2,949자** SQL이 생겼다. SHA-256 `ee7e189e4166a1135e442067d5f4fe9683f5dc9f68c57ff360fceb8c03be3444`. 이전 클립보드 데이터 복원도 기록했다. | `key-ddl-clipboard-source/fixture-ddl.txt`, `result.json` |
| `people` 테이블, `Ctrl+Alt+Shift+B` DDL을 콘솔로 | 새 `console_1 [RB Keymap Fixture]` 탭이 열리고 해당 테이블의 `create table` 및 `create index` SQL이 편집기에 들어갔다. | `key-ddl-console-table/after-0.png` |
| 소스, `Ctrl+Alt+Shift+B` | 소스를 선택한 두 번의 입력에서 새 콘솔 탭이나 대화창의 **눈에 보이는 변화는 없었다**. 이유와 내부 처리 여부는 확인하지 못했다. | `key-ddl-console/`, `key-ddl-console-source-retry/` |
| 소스, `Ctrl+D` 복제 | 설정창의 왼쪽 목록에 `RB Keymap Fixture [2]` 초안이 생겼고 연결 주소·사용자·DB 표시가 원본과 같았다. 별도의 새 콘솔도 관찰했다. | `key-duplicate-source/after-0.png`, `duplicate-escape-2/after-0.png` |
| 복제 설정창의 Cancel만 클릭 | `RB Keymap Fixture Applied [2]` 초안이 있던 창이 닫혔고, 탐색기에는 이 초안이 남지 않았다. 이전의 Cancel 뒤 Escape까지 누른 혼합 실행은 취소 결과 판정에서 제외한다. | `key-duplicate-cancel-only-2/after-0.png`, `cancel-duplicate-only/after-0.png` |
| 복제 이름 변경 후 Apply, Close | 이름을 `RB Keymap Fixture Applied`로 입력하고 Apply를 누르니 Apply가 비활성화되고 Cancel은 Close로 바뀌었다. Close 뒤 탐색기에 바뀐 이름의 소스가 남았다. | `set-applied-name/`, `apply-duplicate/`, `close-applied-duplicate/` |

[기존 공식 Windows 키맵 대조표](keymap-complete-scope-audit-20261202.md)의 KX-D-001, 002, 006, 012는 각각 DataGrip 공식 [Database Explorer 도움말](https://www.jetbrains.com/help/datagrip/database-explorer.html?keymap=primary_default_for_windows)에 연결돼 있다. 위 표는 이 키를 **설치된 앱에 실제 입력해서 본 결과**이며, 공식 문서에 적힌 이름과 분리해 기록했다.

Force Refresh의 내부 캐시 무효화 범위, 일반 Refresh와의 차이, 소스 B의 무반응 원인, 복제한 비밀번호가 재연결에 사용 가능한지, MariaDB 원본 동작은 확인하지 않았다. 시험 테이블을 제거했고, 격리 DataGrip·소유 MySQL 프로세스, 임시 서버 포트, 데이터 폴더와 C: 별칭 junction의 종료·부재를 확인했다.
