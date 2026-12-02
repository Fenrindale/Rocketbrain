# DataGrip 데이터 소스 중앙 흐름 요구사항

2026-12-03. `DG-WF-DATASOURCES-001`은 기존 MySQL 연결 항목 `DG-001`보다 넓은 사용자 흐름이다. 공급자별 연결 가능 범위는 [51종 적용성 원장](requirements-coverage-ledger-20261202.md)의 4단계 칸에서 따로 판정한다. 이 문서는 중앙 창의 공통 배치와 입력 계약을 기록한다.

| 관문 | 확인할 결과 |
| --- | --- |
| 진입 위치 | 빈 Home의 New Data Source, Database Explorer의 `+` > Data Source > 공급자, File > Data Sources, `Ctrl+Alt+Shift+S`, 기존 소스의 Properties가 같은 관리 창으로 이어진다. |
| 활성 조건 | 데이터 소스가 없는/있는 프로젝트, 새/기존 소스, 프로젝트/전역 소스, 각 공급자의 드라이버 상태, 신뢰·연결 상태에 따라 선택지와 편집 가능 상태를 확인한다. |
| 창·팝업 | 왼쪽 Data Sources/Drivers 목록과 Add·Remove·Duplicate·Go to Driver, 오른쪽 General·Options·SSH/SSL·Schemas·Advanced, Test Connection·Apply·OK·Cancel의 배치와 공급자별 차이를 기록한다. |
| 입력·취소 | 공급자 선택, 호스트·포트·DB·사용자·비밀번호, 드라이버, 인증·TLS·스키마를 바꾸고 Test와 Apply/OK를 분리한다. 새 소스·기존 소스 변경에서 Cancel과 Escape 뒤의 저장 상태를 확인한다. |
| 오류 | 드라이버 부재·인증 실패·연결 거부·TLS 오류·잘못된 주소와 서버 응답을 구분하고, 오류 뒤 입력과 이전 연결이 어떻게 남는지 확인한다. |
| 성공 | Test 성공 뒤 중앙 창 상태, Apply/OK 뒤 Explorer 노드·콘솔·그리드로 이어지는 연결, 선택된 공급자와 세션을 확인한다. |
| 재시작 | 프로젝트/전역 소스, 비밀번호 정책, 드라이버, 선택 스키마와 Explorer 표시가 앱 재시작 뒤 어떻게 복원되는지 확인한다. |

공식 근거: [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html), [Data sources](https://www.jetbrains.com/help/datagrip/managing-data-sources.html). 원본 설치본에서는 [PostgreSQL 빠른 진입과 설정 창, All Data Sources 메뉴](datagrip-postgresql-data-source-dialog-observation-20261203.md)를 직접 열고 닫았다. 다른 진입점·대화창 Cancel/OK/Apply·연결 결과는 미확인이다. 기존 `P0-SCREEN-009`는 **Query Console 선택·파일 관리** 계약이므로 데이터 소스 진입 증거를 그 ID에 연결하지 않는다.
