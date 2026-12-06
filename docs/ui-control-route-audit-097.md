# 0.88 화면 버튼·설정 진입점 감사

2026-12-05, Desktop 0.88.0 소스 `78f73f69`에서 Home, 빈 Database Explorer, Settings, Processes, Invalidate Caches, Data Sources and Drivers, Database Output의 **눈에 보이는 비활성·누락 진입점 15개**를 [기계 판독 목록](ui-control-route-audit-097.json)에 기록했다. 각 행에는 실제 소스 상태, 관련 기능/화면 계약, 다음에 구현할 동작을 적었다. 원본·Rocketbrain 설치본에 새 입력을 보내지 않았다.

| 구역 | 확인된 공백 | 다음 우선 동작 |
| --- | --- | --- |
| DataGrip 빈 Home | New Agent Session, Online Help, Start Tour가 항상 비활성 | 원본 버튼을 누른 뒤 뜨는 화면과 취소·완료 흐름을 관찰하고 독립 경로를 연결 |
| DataGrip 빈 Database Explorer | Google Cloud·AWS·Azure와 Demo PostgreSQL·MySQL 버튼이 항상 비활성 | 자격 증명 범위·독립 예제 서버를 정해 실제 연결과 재열기까지 검증 |
| DataGrip Output and Results | 결과 위치, Window 모드 포커스, 주석 기반 결과 제목 설정이 없음 | 설정 선택이 실제 결과 탭·초점·제목에 반영되는지 SQL 실행으로 확인 |
| Data Sources and Drivers | PostgreSQL Authentication 선택은 User & Password 한 가지로 고정 | 원본 선택지를 관찰하고 지원 가능한 인증을 Test Connection까지 연결 |
| IntelliJ Settings/Processes/Invalidate Caches | Advanced Settings는 안내문뿐이며, 분석 Pause와 캐시 무효화 버튼·선택지도 비활성 | 원본의 상태·옵션을 관찰하고 안전한 재시작/복구 결과를 구현 |

DataGrip Home과 Explorer의 버튼 **위치와 이름**은 기존 Craft Anything CLI 0.6.1 클린룸 캡처에서 확인했다. 그 버튼을 누른 원본 결과는 확인하지 않았다. 결과 위치 등 설정은 [DataGrip 공식 2026.3 문서](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html), 분석 Pause와 캐시 옵션은 [IntelliJ 프로젝트 분석](https://www.jetbrains.com/help/idea/2026.3/project-analysis.html)·[캐시 무효화](https://www.jetbrains.com/help/idea/2026.3/invalidate-caches.html), Advanced Settings는 [공식 설정 설명](https://www.jetbrains.com/help/idea/2026.3/advanced-settings.html)을 근거로 **검수할 동작**을 적었다. 해당 대화창의 원본 픽셀과 실제 입력 결과는 아직 관찰하지 않았다.

처음에는 비활성이지만 결과가 생기면 켜지는 Query Plan·Clear Output·Map·Pin/Export는 공백 15개에서 제외했다. Java Home의 Open/New/Clone 및 기본 Run/Debug 버튼은 이번 소스 범위에서 고정 비활성을 찾지 못했지만, 실제 사용자의 키·마우스 입력이 성공했다는 뜻은 아니다. 사용자 보고 Ctrl+클릭은 별도 설치본 재현이 필요하다.

이 목록은 전체 UI 버튼 수나 제품 동등성 비율이 아니다. 기존 요구사항 원장의 동일 조건 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400** 그대로다.
