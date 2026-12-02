# Data Sources and Drivers 중앙 창 소스 검증 (2026-12-02)

DataGrip 2026.3의 [Data Sources and Drivers 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)을 기준으로 Rocketbrain Database 모드에 중앙 대화창을 연결했다. Home, File > New > Data Source, File > Data Sources, Database Explorer의 새 연결·편집이 같은 창을 연다. 단축키 `Ctrl+Alt+Shift+S`도 이 창을 연다. **원본 설치본과 Rocketbrain 새 설치본에서 같은 버튼·키를 직접 재생한 결과는 아직 없다.**

왼쪽 Data Sources/Drivers와 소스·공급자 목록, 오른쪽 General·Options·SSH/SSL·Schemas·Advanced 탭, 하단 Test Connection·Cancel·Apply·OK를 배치했다. 기존 백엔드의 초안·검사·저장·취소·부분 적용 결과를 표시하고, 입력한 비밀번호는 화면 상태 응답·문제 메시지에 넣지 않는다. 공급자 51종의 문서상 이름은 목록에 두되, 현재 중앙 창에서 추가할 수 있는 어댑터는 MySQL·MariaDB뿐이다. 다른 49종은 추가할 수 없는 상태로 표시한다. [중앙 창 소스](../desktop/workbench/rocketbrainTitlebar.ts) · [상태 모델](../src/db/data-source-dialog-session.js)

집중 소스·DOM·프로필 테스트 **113/113**과 빌드가 통과했다. 처음 통합 실행에서 이전 입력 함수를 제거하며 남은 문법 오류를 발견해 수정했고, 같은 조합을 다시 통과시켰다. 실패하는 Test, Apply 후 비밀번호 입력 제거, Cancel, TLS Verify 선택 뒤 DNS 입력 표시와 부분 적용 수를 모의 상태로 검사했다. 별도의 MySQL·MariaDB 일회용 실서버 시험 **3/3**은 [백엔드 상태 모델](data-source-dialog-model-round-20261202.md)의 Test·Apply·재시험·Cancel 결과를 확인한 것이다. 새 중앙 창에서 실제 버튼을 눌러 두 서버에 연결한 시험은 아니다.

같은 소스의 전체 오프라인 회귀는 **2,890건 중 2,584건 통과, 306건 조건부 건너뜀, 실패 0건**으로 끝났다. 조건부 건너뜀을 UI 동등성 검증으로 세지 않는다.

확장 VSIX `0.185.0`은 선언된 41개 파일의 내용 일치와 ZIP CRC 검사를 통과했다. Desktop `0.31.0` 설치 파일을 핀 고정 Code OSS 배포본과 이 VSIX로 만들고 D 드라이브 격리 경로에 설치했다. 설치 종료 코드 0, 격리 표시 파일, 내장 확장 `0.185.0`, 패치된 workbench SHA-256이 패키지 영수증과 일치했다. 이 검사는 새 중앙 창을 **클릭한 결과가 아니다**. `0.31.0`은 아직 GitHub 릴리스에 게시하지 않았다.

남은 창 기능은 Comment, URL만으로 연결, 드라이버 JAR 다운로드·선택, 완전한 SSH/SSL, 스키마 필터, `For session`·`Until restart` 비밀번호 수명, 49종 공급자별 어댑터와 실제 서버 검증이다. 각 공급자의 연결·탐색·질의·그리드 편집 범위도 [별도 단계](p0-screen-contracts-provider-audit-20261202.md)로 판정한다.
