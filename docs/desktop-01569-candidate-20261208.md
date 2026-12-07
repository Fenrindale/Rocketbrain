# Desktop 0.156.9 관리형 SQL 콘솔 실행 계획 설치 후보

2026-12-08. 설치된 DataGrip 2026.3의 SQL 콘솔에서 Explain, View Parameters, Query Execution Settings를 관찰했다. 입력은 정확한 창·프로세스 확인 뒤 수행했고 화면 읽기는 Craft Anything CLI의 clean-room 모드로 기록했다. 원본 관찰은 [별도 문서](desktop-01569-observation-20261208.md)에 있다. 화면 캡처는 Git에서 제외한 `research/captures/paired/original-maria-01569/`와 `research/captures/paired/rocketbrain-maria-01569/`에 있다. 비밀번호와 연결 정보는 문서·Git에 포함하지 않았다.

## 원본에서 확인한 흐름

DataGrip 콘솔의 Execute 바로 다음 Explain 드롭다운에는 `Explain Plan`과 `Explain Analyse`가 이 순서로 표시됐다. 원본에서 두 항목을 선택한 뒤의 결과 화면은 관찰하지 않았다. View Parameters는 빈 콘솔에서는 창을 열지 않았고, 실행하지 않은 `SELECT :rb_probe_param;` 초안에서는 별도 440×134 Parameters 창을 열어 매개변수 이름·문장 종류·`<null>` 값을 보여줬다. 값 셀은 직접 편집할 수 있었다. Query Execution Settings는 900×700 `Settings – default` 창의 `Database > Query Execution > Execute`로 이동했다. 커서 위치·선택 실행·결과 탭·매개변수 검토·경고의 관찰된 기본값과 선택지는 관찰 문서에 적었다. 이 설정은 저장하지 않았고 SQL도 실행하지 않았다.

## Rocketbrain 변경과 실제 검사

관리형 SQL 콘솔의 도구막대는 **Execute → Explain → Query History → In-Editor Results → Tx → Cancel** 순서로 정리했다. Explain 메뉴는 `Explain Plan`을 해당 콘솔 문서·프로필·연결 상태에 묶어 실행하며, 연결이나 문서가 바뀌면 실행을 거부한다. 계획 SQL 자체는 같은 프로필의 별도 메타데이터 연결에서 실행한다. `Explain Analyse`는 관리형 콘솔에서 아직 비활성이다. 명령 팔레트의 Explain Plan도 같은 경로를 사용한다. Workbench 도구막대 코드를 별도 모듈로 분리해 Windows 배포 크기 검사를 통과하게 했다.

첫 0.156.9 격리 설치본에서 소유한 MariaDB 11.4.8의 관리형 `console_2.sql`을 열고 Explain 메뉴의 두 항목을 직접 확인했다. 안전한 `SELECT 1;` 초안을 입력해 `Explain Plan`을 눌렀을 때 오른쪽에 `Visual EXPLAIN MariaDB 11.4.8-MariaDB · rocketbrain_fixture` 패널과 두 계획 노드가 나타났고, 아래 Database Output에도 Query Plan 기록이 생겼다. 실행 후 초안을 지우고 빈 파일을 저장했다. 이 설치본의 도구 순서는 Execute → History → Explain이었으므로 원본 배치와 달랐다.

순서를 고친 **최종 0.156.9 패키지**의 VSIX SHA-256은 `5afb1503438f52a8d3efcefab028088c3de9a5d8de9e5d8d655a85424a29c50a`, 설치 파일 SHA-256은 `9eca0a26ea2371e8d2c3c4208234dd96115528ecdac1aa4c9ed1c6ead4a01c69`다. 별도 폴더에 설치한 Workbench의 SHA-256 `d28730883070feb0d704ff0d93a20b2ee7548644501da0bd62ee20cddc5f2f69`와 내장 확장 매니페스트의 SHA-256 `c6ef0cf2621435a18cc1788745b41f471bad64ff83701f316d0d8225e5373bed`는 패키지 기록과 일치했다. 이 최종 설치본에서 소유 MariaDB 소스를 연결하고 관리형 `console_3.sql`을 열어 **Execute → Explain → History** 순서를 화면에서 확인했다. Explain 버튼을 직접 누르자 `Explain Plan`은 활성, `Explain Analyse`는 비활성으로 표시됐다. 화면 기록은 `research/captures/paired/rocketbrain-maria-01569-final2/open-console/after.png`와 `explain-menu/after.png`에 있다. 최종 설치본에서 Plan 실행과 결과 화면은 반복하지 않았다.

Desktop 관련 시험 **420/420**, 실행 계획 시험 **7/7**, 소유한 MySQL 8.4.13·MariaDB 11.4.8 관리형 콘솔 실서버 시험 **3/3**이 통과했다. 실서버 시험은 두 프로필을 동시에 열어 각각의 서버에 계획을 보내고 오래된 연결·문서 변경·신뢰 해제 시 실행을 거부하는지 확인했다. 이 수치는 원본과의 전체 UI 동등성을 뜻하지 않는다.

## 남은 범위

View Parameters의 별도 창, Query Execution Settings 화면과 실행 선택 정책은 Rocketbrain에 아직 없다. 관리형 콘솔의 `Explain Analyse`와 원본 계획 결과 UI 비교도 남았다. 콘솔 연결의 임시 테이블·세션 변수·트랜잭션 상태를 별도 메타데이터 연결에서 재현하는 범위도 미검증이다. 원본 도구줄의 Playground, AI, 오른쪽 schema 선택기 및 다른 옵션 배치도 맞지 않는다. 최종 패키지의 Plan 실행 결과는 설치 화면에서 다시 눌러 확인해야 한다. 전체 P0 동일 조건 화면 수락은 **0/322**이며 216행 기능표는 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다.
