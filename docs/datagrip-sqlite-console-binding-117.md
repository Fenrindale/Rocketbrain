# SQLite 데이터 소스 콘솔의 실행 대상 고정

2026-12-05. [DataGrip 2026.3 SQLite 안내](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html)는 File 또는 Database Explorer에서 SQLite 파일 데이터 소스를 만든 뒤 Test Connection과 OK를 거쳐 Explorer의 **선택한 데이터 소스**에서 F4로 질의 콘솔을 여는 흐름을 설명한다. 기존 [원본 Craft 관찰](datagrip-data-source-entry-observation-20261203.md)은 Explorer와 시작 화면의 진입 위치만 확인했고, SQLite 대화창이나 콘솔의 동일 입력 결과까지 관찰한 기록은 아니다.

Rocketbrain의 중앙 창은 기존 파일의 Test/Apply, 저장·재열기, Explorer 테이블, 읽기 전용 SQL 결과 경로를 갖고 있었다. 다만 `rocketbrain.sqlite.newQuery`로 만든 콘솔은 선택 당시 스냅샷에 연결되지 않았다. 실제 소유 임시 파일 `A.sqlite`의 콘솔을 연 뒤 `B.sqlite`를 선택하고 A의 콘솔을 실행하면 **B의 행이 반환**되는 것을 새 회귀 시험에서 수정 전 확인했다. SQL 문서가 대상으로 삼은 데이터 소스와 다른 파일에서 실행되는 결함이었다.

콘솔 문서를 만들 때 당시 SQLite 스냅샷 세션을 연결하고, 실행 전에 같은 세션이 활성 상태인지 검사한다. 다른 파일로 전환하거나 같은 파일을 닫고 다시 연 예전 콘솔은 질의 준비 전에 거부하고 선택한 소스에서 새 F4 콘솔을 열도록 안내한다. 문서를 닫으면 연결 기록을 버린다. 출처가 묶이지 않은 일반 SQLite SQL 문서도 현재 파일에 암묵적으로 실행하지 않는다. 연결된 콘솔 안에서는 기존의 정확한 쿼리 검토·취소, 읽기 전용 실행, 결과 패널 경로를 유지한다.

`test/sqlite-console-binding.test.js`는 Node의 SQLite로 만든 서로 다른 소유 임시 파일 두 개를 사용한다. 중앙 대화창의 Test/Apply, 실패한 파일 Test와 Cancel, 새 대화창에서의 재열기, Explorer 객체·콘솔 노드, A와 B의 다른 행, 검토 취소, 파일 전환·재연결 후 잘못된 콘솔 거부, 실제 결과와 두 원본 파일의 SHA-256 보존을 확인한다. 관련 SQLite 시험 **10/10**을 통과했다. 설치본 GUI와 원본 DataGrip에 입력하지 않았으며, [51×7 연결 관문](datagrip-provider-connection-contracts-20261203.json)의 원본·설치본 동일 조건 수락 **0/357**은 그대로다. 새 파일 생성, WAL, URL only, 추가 스키마와 DataGrip 전체 그리드 동작은 이 변경의 범위가 아니다.
