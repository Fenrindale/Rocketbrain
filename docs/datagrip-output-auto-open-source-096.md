# DataGrip Database Output 자동 열기 소스 범위

2026-12-05. [DataGrip 2026.3 Output and Results 설정](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)의 `Open tool window after query execution` 다섯 선택지를 Rocketbrain Settings > Database > Query Execution > Output and Results에 연결했다. 설정은 Apply로 저장하고 Cancel은 변경을 버린다.

| 선택 | 현재 Rocketbrain의 SQL 실행 결과 처리 |
| --- | --- |
| All output | 현재의 실행 시작 시 Database Output 열기를 유지한다. 결과 없는 실행의 일반 로그도 보인다. |
| Query output, errors, and result sets | 결과 집합 또는 실행 오류가 있을 때 완료 후 연다. |
| Errors and result sets | 결과 집합 또는 실행 오류가 있을 때 완료 후 연다. |
| Result sets | 열이 있는 결과 집합을 받았을 때 완료 후 연다. |
| Never | 자동으로 열지 않는다. Alt+8과 Database Output 명령은 계속 사용할 수 있다. |

현재 SQL 경로에는 별도의 서버 메시지/`DBMS_OUTPUT` 수집 채널이 없다. 따라서 두 번째와 세 번째 선택은 현재 같은 결과를 낸다. 서버 메시지가 있다는 가정으로 도구창을 열지 않는다. `All output` 기본값은 기존 Rocketbrain 동작을 유지하기 위한 선택이다. 원본 DataGrip의 기본값은 이 공식 문서에 명시되지 않았고 실제 Settings 화면에서도 아직 확인하지 않았다.

실제 `rocketbrain.runQuery` 명령을 거치는 격리 SQLite 서비스 시험에서 다섯 선택지별 결과 집합·결과 없는 완료·오류의 15개 조합, `Never` 후 수동 Database Output 열기와 결과 기록 보존을 확인했다. 데스크톱 Settings DOM 시험은 다섯 항목의 순서, Cancel, Apply, 재열기 값을 확인했다. 원본과 설치본의 동일 입력 화면·포커스·위치는 Windows 잠금 해제 알림 전이라 검증하지 않았다.
