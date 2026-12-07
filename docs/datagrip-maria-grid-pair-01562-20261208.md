# MariaDB 결과 그리드 원본·설치본 비교

2026-12-08. 원본 DataGrip 2026.3의 기존 활성화 프로필과 Rocketbrain Desktop 0.156.2의 별도 사용자 데이터 프로필을 각각 **1400×992** 창으로 열었다. 두 제품은 같은 일회용 로컬 MariaDB 11.4.8 서버의 `rocketbrain_fixture.transaction_probe`를 사용했다. 두 행이 있었고, id=1의 시작값은 `value_text='original'`, `version=0`이었다. 화면은 Craft Anything CLI와 정확한 창 캡처로 읽었으며 입력 후 서버 상태는 별도 연결에서 조회했다.

| 단계 | 원본 DataGrip | Rocketbrain 0.156.2 설치본 |
| --- | --- | --- |
| 연결 | MariaDB 드라이버를 내려받고 Data Sources의 Test Connection에서 11.4.8 확인 | Data Sources의 Test Connection에서 11.4.8 확인. 내장 MySQL 호환 드라이버 사용 |
| 탐색·열기 | 탐색기에서 스키마·테이블을 펼치고 `transaction_probe`를 선택해 F4로 중앙 표 열기 | 같은 스키마·테이블을 펼치고 F4로 표 탭 열기 |
| 편집 | id=1 `value_text`를 더블클릭해 `RBOriginalMaria01562` 입력 | 같은 셀을 더블클릭해 `RBRocketMaria01562` 입력 |
| Enter | 변경이 표에 보류되고 독립 서버 연결의 값은 `original` | 변경이 표에 보류되고 독립 서버 연결의 값은 `original` |
| Ctrl+Enter | 독립 연결에서 새 값과 `version=0` 확인 | 독립 연결에서 새 값과 `version=0` 확인 |
| 종료 | 조건부 UPDATE로 id=1을 `original`, `version=0`으로 복원 | 같은 방법으로 복원 |

**화면 차이:** 원본의 연결 설정은 스타일이 적용된 중앙 창이지만 이 Rocketbrain 설치본의 Data Sources 보조 창은 스타일이 빠져 기본 HTML로 표시됐다. 원본의 F4 결과 창에는 상단 제출·되돌리기·트랜잭션 도구막대와 WHERE·ORDER BY 줄이 있다. Rocketbrain에도 대응 조작이 있지만 배치가 다르고, 오른쪽 Files 창이 기본으로 열려 표 영역이 좁다. 연결 방식도 원본은 MariaDB 전용 드라이버를 내려받았고 Rocketbrain은 내장 호환 드라이버를 사용했다.

같은 서버·표·창 크기·키 입력에서 **두 제품의 편집·제출 결과는 각각 실측**했다. 그러나 프로필과 초기 화면 상태가 다르고 연결 설정·그리드 배치가 일치하지 않아 P0 동일 조건 쌍 수락은 **0/322**로 유지한다. 취소, 오류, 수동 트랜잭션과 이 수정 이후의 설치본 화면은 아직 검증하지 않았다. 원시 화면·입력·Craft 기록은 Git에서 제외한 로컬 자료에 보관하고 접속 비밀번호는 공개하지 않는다.
