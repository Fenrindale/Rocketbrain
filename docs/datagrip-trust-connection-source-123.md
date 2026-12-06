# 미신뢰 프로젝트의 DB 연결 승인 흐름

2026-12-06 소스 작업. [DataGrip 2026.3 릴리즈 노트](https://www.jetbrains.com/help/datagrip/2026.3/release-notes-datagrip.html)는 미신뢰 프로젝트에서 Connect와 Data Sources and Drivers의 Test Connection 전에 프로젝트 신뢰를 묻고, Safe Mode에서는 연결을 막는다고 설명한다.

Rocketbrain 중앙 Data Sources 창의 Test Connection은 미신뢰 상태에서 설명·**Trust Project**·**Stay in Safe Mode** 선택을 보여준다. 신뢰를 승인하면 현재 작업 폴더의 신뢰 상태를 다시 읽고 동일한 연결 검사를 재시도한다. 취소, 폴더 변경, 승인 실패에는 연결하지 않는다. DB 탐색기의 Connect/Test와 전용 콘솔도 기존 프로젝트 신뢰 대화상자를 통해 연결 여부를 결정한다. `desktop/workbench/rocketbrainTitlebar.ts`와 `src/db/connection-profiles-vscode.js`의 소스 경로이며, 비밀번호·드라이버 실행은 신뢰 확인 뒤에만 진행한다.

집중 시험은 중앙 세션 31/31과 Workbench 신뢰 관련 5/5가 통과했다. DuckDB 모드 변경을 함께 병합한 뒤 중앙 연결 시험 41/41, 관련 Workbench 시험 14/14, 확장 빌드가 통과했다. 원본 DataGrip 화면과 Rocketbrain 설치본의 버튼·팝업·키·취소·재시도 결과를 같은 조건으로 누르지는 않았다. 실제 MySQL/MariaDB 연결도 이번 변경에서는 별도로 검증하지 않았다.
