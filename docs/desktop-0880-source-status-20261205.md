# Desktop 0.88.0 소스 상태

2026-12-05. 내장 확장은 0.239.0이다. 기존 Craft Anything CLI 클린룸 캡처의 IntelliJ IDEA·DataGrip 2026.3 Home을 소스 화면과 대조해 IDEA의 검색 줄과 중앙 하단 Plugins·Theme 위치, DataGrip 빈 Database Explorer의 세 그룹·넓은 버튼 배치를 고쳤다. 실제 버튼을 누르는 원본·설치본 비교는 아직 하지 않았다. [Home 배치](home-layout-source-095.md) · [Database Explorer](datagrip-explorer-welcome-layout-source-095.md)

Enterprise Clone 창은 같은 서버의 SCP 형식과 `ssh://git@...` 주소를 Git 자격 증명·SSH 키 경로로 전달한다. 실제 Enterprise SSH 복제와 복제 후 Java 탐색은 확인하지 않았다. [입력 범위](enterprise-clone-ssh-ui-source-094.md)

DataGrip `Settings > Database > Query Execution > Output and Results`에는 실행 후 Database Output 자동 열기 다섯 선택지를 연결했다. 현재 서버 메시지 출력 채널이 없어 두 선택지는 동일한 결과를 내며, 나머지 결과 위치·고급 설정은 남아 있다. [설정 범위](datagrip-output-auto-open-source-096.md)

소스 통합 시험 **272/272 통과**, 확장 빌드 통과. VSIX 41개 파일의 내용·CRC와 [격리 설치 후보](desktop-0880-package-candidate-20261205.md)의 Workbench·내장 확장 해시를 확인했다. [216행 기능표 감사](feature-citation-reconciliation-095.md)는 구현 196·부분 8·호스트 제공 12행, 전달 주체 충돌 0건, 직접 소스 경로 누락 0건, 호스트 제공 기능의 직접 시험 경로 부재 12건이다. 이는 원본 동등성 완료율이 아니다.

현재 Windows 등록 설치는 0.59.0이고 0.88.0은 격리 설치 후 파일만 검증한 후보이다. 사용자가 보고한 Ctrl+클릭 실패 세션의 원인은 확인되지 않았다. 원본과 설치본을 같은 조건에서 입력한 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. Windows 잠금 해제 알림 전 새 원본·설치본 키·마우스 입력은 하지 않았다.

후속 [가시적 컨트롤 경로 감사](ui-control-route-audit-097.md)는 이 0.88 소스에서 항상 비활성 또는 누락된 진입점 15개를 선택해 기록했다. 초기에는 비활성이지만 결과 상태에서 켜지는 버튼은 제외했다. 이는 전체 UI 버튼 수나 동등성 비율이 아니다.
