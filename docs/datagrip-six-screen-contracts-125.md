# DataGrip 여섯 화면의 독립 검증 계약

2026-12-06. [이전 화면 흐름 중복 대조](datagrip-priority-screen-flow-dedupe-20261205.md)에서 정식 P0 화면 계약과 별개로 남긴 여섯 화면을 [행별 원장](datagrip-six-screen-contracts-125.json)에 등록했다. 화면마다 진입, 활성 조건, 창, 입력·취소, 실패, 성공, 재시작·보존의 일곱 관문을 적었다. **42칸은 추가 검증 후보이며 수락한 관문은 0개**다. 기존 P0 화면 322칸에 더해 완료율을 만들지 않는다.

| 공식 화면 | 현재 소스 범위 | 설치본에서 확인할 핵심 |
| --- | --- | --- |
| [Confirm Drop](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html) | MySQL/MariaDB 테이블·뷰의 SQL 검토, 콘솔 열기, 보호된 실행 | Delete/메뉴 진입, 옵션별 미리보기, 취소·오류·실행 뒤 트리 |
| [Project analysis](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html) | SQL 파일 범위의 상태 표시와 Processes, 일시 중지·재개 | 스캔과 분석의 다른 제어, 완료 뒤 코드 기능, 재시작 |
| [JDBC Log Settings](https://www.jetbrains.com/help/datagrip/2026.3/reporting-connection-issues.html) | 저장된 JDBC 소스의 일부 메모리 이벤트·연결 시도 요약 | 드라이버 로그 파일·경로·사용자 정의 JUL 설정과 재연결 |
| [Introspector diagnostics](https://www.jetbrains.com/help/datagrip/2026.3/reporting-database-objects-list-in-the-database-tree-is-not-accurate.html) | 활성 MySQL/MariaDB 소스의 세 로컬 파일과 알림 | 원본 파일 내용, 오류 뒤 남는 파일, 알림의 디렉터리 링크 |
| [Generate code](https://www.jetbrains.com/help/datagrip/2026.3/generating-code.html) | 같은 소스의 테이블·뷰 최대 32개로 Java POJO 생성 | Code > Generate 엔터티 팝업, 설치본 다중 선택, 폴더 취소·출력 |
| [Notifications](https://www.jetbrains.com/help/datagrip/2026.3/notifications.html) | Database 모드 설정과 Timeline 창, 제한된 풍선 알림 | 이벤트별 팝업 유형, 읽지 않음 표시, 제안 숨김, 재열기 |

위 표의 소스 판정은 코드 경로만 확인한 것이다. 공식 문서는 동작 기준을 제공하지만 원본의 현재 기본값·팝업 위치나 Rocketbrain 설치본의 같은 입력 결과는 제공하지 않는다. 사용자가 잠금 해제를 알린 뒤 원장의 관문마다 Craft Anything CLI 관찰과 두 설치본 입력 결과를 따로 기록한다. 원본의 지원 불가·버전별 조건도 실패가 아닌 별도 상태로 남긴다.
