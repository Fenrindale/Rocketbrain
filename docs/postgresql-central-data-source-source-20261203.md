# PostgreSQL 중앙 데이터 소스 화면 소스 범위 (2026-12-03)

PostgreSQL 공급자를 Data Sources and Drivers의 같은 창에서 선택하도록 연결했다. General의 이름·호스트·포트·사용자·비밀번호·데이터베이스, Schemas의 단일 스키마, SSH/SSL의 로컬 루프백 또는 검증된 TLS, Advanced의 로컬 JDBC JAR 경로를 사용한다. JAR 선택은 설치된 파일 선택 창으로 이어진다. 다른 공급자의 지원 범위는 이 변경으로 늘어나지 않는다.

Test Connection은 선택한 JAR과 추가 라이브러리의 바이트를 다시 조사하고 정확한 JAR 승인 대화창을 거친 뒤 임시 연결을 시도한다. 성공·실패는 중앙 창에 표시하고 Test만으로 프로필을 저장하거나 JDBC 활성 연결을 바꾸지 않는다. Apply/OK는 신규 프로필의 JAR 승인을 거쳐 기존 JDBC 프로필 저장소에 기록한다. 기존 PostgreSQL 프로필의 이름·사용자·주소·데이터베이스·스키마는 최신 저장 상태와 비교한 뒤 바꾼다. Cancel은 현재 창의 미적용 변경을 버린다. 저장된 프로필은 재시작 후 같은 중앙 목록에 다시 표시되고 기존 JDBC 탐색기·연결·콘솔 경로를 사용한다.

현재 제한: PostgreSQL 비밀번호는 저장하지 않으며 매 연결에 입력한다. 중앙 창에서는 기존 승인 JAR을 교체하거나 추가 라이브러리를 선택하지 못한다. 기존 Driver Versions 기능에서 별도로 관리한다. 새 중앙 프로필은 로컬 JAR 하나를 사용한다. SSH 터널, 다중 스키마, 범용 JDBC URL 편집, 기타 DataGrip 공급자 기능은 이 화면에 없다. `localhost` 같은 비숫자 루프백도 인증서 검증 없이 허용하지 않는다. 원본 DataGrip의 PostgreSQL 빠른 진입과 설정창은 [Craft CLI 입력으로 관찰했다](datagrip-postgresql-data-source-dialog-observation-20261203.md). 원본과 설치본의 [배치 차이](datagrip-postgresql-dialog-visual-gap-20261203.md)는 확인했지만 같은 입력 조건에서 동등성을 판정하지 않았다.

검증은 중앙 세션의 PostgreSQL Test 비저장·Apply·Cancel·재열기, 비밀번호 비저장 정책, 승인 프로필의 경로·사용자 재시작 보존, 입력 화면의 JAR 선택을 소스/UI 모의 시험으로 수행했다. `node --test --test-reporter=dot test/data-source-dialog-session.test.js test/desktop-workbench.test.js test/jdbc.test.js test/postgresql-jdbc.test.js test/postgresql-dialog-adapter.test.js`와 `node scripts/build.js`를 통과했다. 이 컴퓨터의 현재 환경에 PostgreSQL 서버·JAR 통합 시험 변수가 없어 실제 서버 Test·Apply·연결·콘솔은 아직 검증하지 않았다.

설치본 입력 시험 `test/postgresql-dialog-installed.cjs`를 격리 프로필의 Rocketbrain Desktop **0.37.0**, 내장 확장 **0.191.0**에서 통과했다. Database Mode → Home의 New Data Source → PostgreSQL을 실제로 클릭했고 같은 Data Sources and Drivers 창에서 General·Options·SSH/SSL·Schemas·Advanced, Test Connection·Apply·Cancel, 기본 이름·호스트·포트·DB·스키마, TLS 선택과 Driver JAR 입력을 확인했다. 이름만 바꾼 미적용 초안을 Cancel로 닫고 다시 연 Data Sources 목록에 초안이 없는 것도 확인했다. 실행 기록과 화면은 `research/captures/postgresql-dialog-installed/postgresql-dialog-C62ESp/`의 `assertions.json`과 세 PNG에 있다. 이 시험은 비밀번호를 입력하거나 서버 연결·Test·Apply를 실행하지 않았으므로 실제 PostgreSQL 접속과 원본 DataGrip 동등성의 증거는 아니다.

Clone 화면 수정이 포함된 최종 0.37.0 격리 설치본 `D:\Rocketbrain-CodeOSS\qa-install-0370-final\Rocketbrain.exe`에서도 같은 시험이 통과했다. 최종 실행 기록과 화면은 `research/captures/postgresql-dialog-installed-final/postgresql-dialog-Q9z7OC/`에 있다.
