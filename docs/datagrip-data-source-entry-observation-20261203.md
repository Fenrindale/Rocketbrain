# DataGrip 데이터 소스 진입 화면 관찰 (2026-12-03)

원본은 격리 설정·캐시 경로의 DataGrip 2026.3이다. Craft Anything CLI 0.6.1 클린룸 native-window-capture로 시작·촬영·종료했다. 원본 코드와 설정 파일의 내용은 읽지 않았다.

## 직접 보인 시작 화면

앞선 캡처 증거 ev_4a9e678fa1cca89b0d701700877d62d0b3dada3d1ce6eb6779898a3e51662e63의 1379×982 화면(research/captures/datagrip-20261203-recheck.png)에서 다음 위치를 확인했다.

| 위치 | 보이는 진입점 |
| --- | --- |
| 왼쪽 Database Explorer 헤더 바로 아래 | + 버튼과 빈 연결 목록의 빠른 데이터 소스 항목. MySQL, Microsoft SQL Server, All Data Sources가 읽힌다. 첫 공급자 행은 도움말 말풍선에 가려 이름을 확정하지 않는다. |
| 왼쪽 중간 | Google Cloud, AWS, Azure Cloud Explorer. |
| 왼쪽 아래 | Demo PostgreSQL, Demo MySQL, Demo SQLite. |
| 중앙 가로열 | New Agent Session, New Data Source, Online Help. New Data Source는 중앙 버튼이다. |

이 화면은 데이터 소스 생성의 **진입 위치**만 보여 준다. 버튼을 누른 뒤의 공급자 메뉴와 Data Sources and Drivers 대화창은 이 캡처에 없다.

## 이번 재촬영과 조작 한계

같은 격리 프로필로 45초와 90초 대기 후 Craft를 재실행했다. 각각 증거 ev_11210b062f99341775765269a9e4ecd4e37f77bc82ce6c3024cffd6c7cbca237와 ev_5bd6642f5784bfe3a2fd16f1e0c2c2b85c49d17b7fbe19effd08756c6adbf8f0가 1379×982 창을 보고했지만 두 PNG는 동일한 SHA-256 FE85B73387D38846032989968E906C95C834D56C4BEC2EC8EA026C6838D00FD0의 검은 화면이었다. 이 두 결과를 UI 관찰로 계산하지 않는다. PNG와 원시 CLI 출력은 제외된 research/captures/에 둔다.

두 번째 UI Automation 트리에는 시스템 창·제목·최소화·최대화·닫기 등의 8개 노드만 있다. New Data Source와 + 버튼은 이름/식별자로 드러나지 않는다. Craft의 runtime-ui-walkthrough-record는 노드 이름을 대상으로 하므로 이 상태에서는 내부 버튼을 지정할 수 없다. 새 데이터 소스 대화창을 열거나 공급자를 고르는 입력은 **0건**이다.

## 공식 문서로만 확인한 계약

[DataGrip 2026.3 Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html)는 헤더 New가 데이터 소스·콘솔·드라이버를 만들고, 빈 목록에서 빠른 진입점과 Alt+Insert가 제공된다고 설명한다. [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html)는 Explorer의 + > Data Source > 공급자 또는 File > Data Sources 진입과 왼쪽 데이터 소스/드라이버 목록, 오른쪽 선택 항목 설정을 설명한다. Host, Port, Database, User 등 필드와 Test Connection 등의 계약은 이 공식 문서 근거다.

위 문서 내용은 원본 설치본에서 실제 대화창을 열어 확인한 결과가 아니다. 공급자 선택 메뉴의 위치·순서, 대화창 기본값, 취소/확인 후 초점과 상태, Rocketbrain 설치본 동일 입력 대조는 미검증이다.
