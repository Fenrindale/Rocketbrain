# 중앙 결과 표의 실제 서버 입력 점검

2026-12-07. Rocketbrain Desktop 0.156.1의 격리 설치본을 새 Database 프로필로 열고 일회용 MySQL 8.4.13과 MariaDB 11.4.8 서버를 각각 연결했다. 접속값은 Git에서 제외한 로컬 `connection.json`만 사용했다. 두 서버의 `rocketbrain_fixture.transaction_probe` id=1은 시험 전에 `value_text='original'`, `version=0`이었다.

| 단계 | MySQL | MariaDB |
| --- | --- | --- |
| 데이터 소스 설정 | 중앙 창 Test Connection에 8.4.13 확인 | 중앙 창 Test Connection에 11.4.8-MariaDB 확인 |
| 탐색기 | 저장 후 스키마와 `tables 7`을 펼쳐 `transaction_probe` 선택 | 별도 소스에서 같은 스키마·테이블 선택 |
| F4 | 중앙 `transaction_probe` 표와 2행 표시 | 중앙 표와 2행 표시 |
| 직접 편집 | id=1의 `value_text` 셀 더블 클릭으로 인라인 입력. 별도 Enable Editing 버튼 없이 쓰기 모드 진입 | 같은 동작 확인 |
| Enter | 제출 버튼 활성화. 독립 연결의 서버 값은 아직 `original` | 제출 전 두 서버 모두 `original` |
| Ctrl+Enter | 독립 연결에서 `RBPaired01561MySQL`, version 0 확인. 제출 버튼 비활성화 | MariaDB만 `RBPaired01561Maria`, version 0 확인. MySQL 값은 `original` 유지 |
| 시험 종료 | 조건부 UPDATE로 id=1을 `original`, version 0으로 복원 | 같은 방식으로 복원 |

이 검사는 **현재 Rocketbrain 설치본의 입력과 서버 반영**을 확인한 것이다. [2026-12-03 원본 DataGrip 관찰](datagrip-central-table-live-pair-20261203.md)의 MySQL 성공 흐름과 입력 순서는 가까워졌지만, 서로 다른 날짜·서버·화면 조건의 결과이므로 동일 조건 P0 쌍 수락으로 계산하지 않는다. 원본 DataGrip의 MariaDB 흐름, 취소·오류·수동 트랜잭션, 그리드 배치와 도구막대 위치는 아직 대조하지 않았다.

원시 화면 읽기와 입력 결과는 Git 제외 `research/captures/paired`에 보관한다. 비밀번호와 접속 문자열은 공개 문서나 Git에 포함하지 않는다.
