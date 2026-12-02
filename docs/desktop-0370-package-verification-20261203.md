# Desktop 0.37.0 격리 설치 검증 (2026-12-03)

확장 0.191.0 VSIX는 선언된 41개 파일의 내용과 ZIP CRC를 확인했다. 최종 VSIX SHA-256은 `308410b324a9b14383cbf1e02b5101fc57a363e2b6a981d4098a98b80e02251f`다. Code OSS 기반 ZIP의 SHA-256은 잠금 파일의 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`와 일치했다. Windows 설치 파일 SHA-256은 `793692b85143c3215e88b4856442aeaa686090ecc1f4b0086d1ebb3f2fdac024`이며 패키지 영수증과 일치한다.

새 `D:\Rocketbrain-CodeOSS\qa-install-0370-final`에 설치한 종료 코드는 0이다. 내장 확장 버전은 0.191.0이고 설치본·저장소 `dist/extension.js`의 SHA-256은 모두 `0f80197e1d34859c7dacfc0cd946b8ad60b5520bc15c89bcac901775d0946b21c`다. 설치된 workbench 번들 SHA-256은 `613248b0b336a758050b1f665f1ccddf32786fda8e4197a00adbaa1850db2d3b`다.

최종 설치본의 빈 Home에서 `Clone`을 누른 뒤 일회용 로컬 Git 원격을 복제했다. `Clone into`·Clone·Cancel이 표시됐고, 복제 후 열기 확인·프로젝트 신뢰·Windows 기본 Java 가져오기 검토창의 Continue를 지나 복제 폴더가 열렸다. 증거는 제외된 `research/captures/clone-installed-0370-final/clone-local-5QUfPU/result.json`이다. 이 새 프로필에서는 폴더가 열린 시점의 Java 엔진이 `configuration-required`여서 Java 모델 동기화 완료까지 검증한 결과는 아니다. GitHub Enterprise 인증·원격 복제도 이 시험으로 입증하지 않는다.

최종 설치본에서 Database Mode → New Data Source → PostgreSQL 선택 뒤 같은 중앙 창의 General·Options·SSH/SSL·Schemas·Advanced, Test Connection·Apply·Cancel, Cancel 후 미적용 초안 폐기를 클릭 시험했다. 증거는 `research/captures/postgresql-dialog-installed-final/postgresql-dialog-Q9z7OC/assertions.json`이다. PostgreSQL 서버 Test·Apply는 실행하지 않았다. [원본 DataGrip 설정 창과의 배치 차이](datagrip-postgresql-dialog-visual-gap-20261203.md)는 남아 있다.

최종 설치본에서 합성 Maven 호출의 Ctrl+Shift+I로 `Greeter.java` 인라인 Peek를 열고 Esc로 닫은 뒤 호출 파일의 탭·초점·해시 유지를 확인했다. 증거는 `research/captures/quick-definition-installed-0370-final-serial2/quick-definition-HX91GQ/result.json`이다. 동시 앱 실행 중 앞선 두 시도는 키 입력 뒤 Peek가 열리지 않았고, 화면에 메뉴가 열린 상태가 남았다. 단독 재실행은 통과했다. 원본 IntelliJ의 떠 있는 Quick Definition 팝업과 UI 배치는 다르다.

추출 VSIX를 최종 설치본 호스트에서 실행한 시험은 활성화·SQL 작업자/WASM·데모 쿼리·완성·쓰기 거부·테이블 미리보기 6개 항목을 통과했다. 전체 오프라인 회귀는 3,080건 중 2,772건 통과, 실패 0건, 환경 조건 건너뜀 308건이다. 별도 소유 MySQL·MariaDB 서버의 중앙 데이터 소스 Test·Apply·저장 뒤 재시험은 3/3 통과했다. 그리드의 설치본 버튼 입력이나 PostgreSQL 실서버 연결을 대신하지 않는다.

기존 인증 경로로 GitHub Enterprise의 대형 Java 프로젝트를 비공개 격리 폴더에 얕게 복제했다. 추적 Java 파일 5,015개이며 자격 증명 파일의 내용을 읽거나 공개 문서에 원격 주소·소스를 넣지 않았다. 0.37.0 설치 후보에서 JDK 메서드 호출 한 곳은 Ctrl+호버 링크와 Ctrl+클릭 뒤 JDK 소스 열기가 통과했다. 같은 복제본의 프로젝트 내부 일반 메서드 호출 한 곳은 정의 공급자가 다른 파일의 대상 하나를 반환했고, 클릭 좌표를 바로잡은 시험에서는 첫 Ctrl+클릭으로 해당 선언 파일을 열었다. 앞선 실패는 시험 도구가 메서드 밖 행을 누른 결과였다. [대형 프로젝트 탐색 검증](java-large-project-navigation-verification-20261203.md)에 범위와 좌표 진단을 남겼다. 한 호출의 성공으로 대형 프로젝트의 모든 참조를 통과 처리하지 않는다.

Craft Anything CLI 0.6.1로 원본 DataGrip 2026.3의 빈 Home에서 PostgreSQL 빠른 행에 Tab·Enter를 보내 설정 창을 열고, 별도 HWND 화면과 제목 표시줄 닫기 뒤의 빈 Home을 기록했다. All Data Sources 메뉴도 Tab 네 번·Enter로 열고 Escape로 닫았다. [원본 관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)과 [배치 대조](datagrip-postgresql-dialog-visual-gap-20261203.md)는 진입 입력과 종료 버튼이 다른 Rocketbrain 시험을 동일 조건 완주 관문으로 계산하지 않는다.

현재 원본·Rocketbrain 설치본의 동일 조건 일곱 관문 완주 수는 0이다. 공개 GitHub Releases에는 이 후보를 게시하지 않았다.
