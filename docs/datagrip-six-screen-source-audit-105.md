# DataGrip 여섯 화면 흐름 소스 대조

2026-12-05. [별도 관찰 후보 6개](datagrip-priority-screen-flow-dedupe-20261205.md)를 Rocketbrain 0.105 소스의 메뉴·명령·창·시험에 대조했다. 아래 판정은 소스 등록 범위에 한정한다. 원본 DataGrip 또는 Rocketbrain 설치본에 입력을 보내지 않았고 동일 입력 수락은 **0/6**이다. [항목별 진입점·취소·결과·근거](datagrip-six-screen-source-audit-105.json)는 별도 JSON에 있다.

| 공식 화면 | 소스 판정 | 현재 진입점과 차이 | 다음 구현·관찰 |
| --- | --- | --- | --- |
| [Confirm Drop](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html) | 제한된 전용 경로 | 탐색기 `Object Actions > Drop…`·Delete → 중앙 창 → Cancel·콘솔·OK. MySQL/MariaDB 단일 테이블·뷰만 다룬다. | 같은 대상·버튼을 원본과 격리 설치본에서 비교하고 다른 객체·공급자 옵션을 분리한다. |
| [Project analysis](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html) | 제한된 전용 경로 | 로컬 SQL/DDL 스캔의 하단 상태 → Processes, pause/resume, Files 제외가 있다. | 원본의 파일 타입 재정의·플러그인·브랜치 변경 트리거와 화면 동작을 대조한다. |
| [JDBC Log Settings](https://www.jetbrains.com/help/datagrip/2026.3/reporting-connection-issues.html) | 전용 경로 미발견 | 탐색기 데이터 소스 `Diagnostics > Show JDBC Log Settings`가 조사한 등록 범위에 없다. | 진단 메뉴·설정 초안·드라이버 로그 경로/수준·재연결을 구현한다. |
| [Introspector diagnostics](https://www.jetbrains.com/help/datagrip/2026.3/reporting-database-objects-list-in-the-database-tree-is-not-accurate.html) | 전용 경로 미발견 | 일반 Refresh/Introspect가 있으나 진단 파일 3개 생성·알림 링크 경로가 없다. | 진단 메뉴, 비밀값 제거한 파일 출력, 결과 디렉터리 링크를 구현한다. |
| [Generate code](https://www.jetbrains.com/help/datagrip/2026.3/generating-code.html) | 연관 경로만 있음 | SQL 편집기·Schema Catalog·Connections의 Alt+Insert는 제한된 `Generate` 선택창을 열고 탐색기의 Alt+Insert는 `New`를 연다. DataGrip `Code > Generate` 메뉴와 `Tools > Scripted Extensions > Generate POJOs`는 없다. | 기존 선택창을 Code 메뉴에 연결하고, 테이블·뷰용 POJO 생성과 출력 폴더 선택을 추가한다. |
| [Notifications](https://www.jetbrains.com/help/datagrip/2026.3/notifications.html) | 연관 경로만 있음 | Code OSS 알림 호출은 있으나 DataGrip 알림 설정·도구창 메뉴/버튼은 조사한 경로에 없다. | 이벤트 그룹별 설정과 알림 도구창의 위치·목록·지우기 흐름을 연결한다. |

소스 판정 집계는 **제한된 전용 경로 2·부분 2·전용 경로 미발견 2**다. 전용 경로 미발견은 조사한 Rocketbrain 등록 범위에 대한 판정이며 Code OSS에 남아 있는 다른 동작까지 부정하지 않는다. 이 여섯 후보는 기존 DataGrip 보조 화면 25개의 분모에 합치지 않았다.
