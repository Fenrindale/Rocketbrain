# 다음 원본·설치본 동일 입력 검증

2026-12-06 읽기 전용 준비. 원본 실행 파일은 IntelliJ IDEA 2026.3 `C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe`, DataGrip 2026.3 `C:\Program Files\JetBrains\DataGrip 2026.3\bin\datagrip64.exe`에 있다. Windows 등록 Rocketbrain은 Desktop 0.59.0(내장 확장 0.210.0), 최신 격리 후보는 `D:\Rocketbrain-CodeOSS\qa-install-01240-source\Rocketbrain.exe`의 Desktop 0.124.0(내장 확장 0.275.0)이다. 첫 조사 시점에는 세 제품의 실행 프로세스가 0개였다. 등록본과 후보를 혼동해 최신 수정이 사용자의 클릭에서 실패했다고 판정하지 않는다.

사용자의 **잠금 해제 완료 통지 후** [쌍 관찰 절차](clean-room-cli-paired-observation.md)를 사용한다. Craft Anything CLI는 `--clean-room`으로 UIA를 읽고, 정확한 창 입력 스크립트는 PID·실행 파일 경로·시작 시각·HWND·전면 상태를 확인한 뒤 입력한다. 비공개 Enterprise 저장소 주소, 인증 값, 소스 내용이 있는 창은 공개 캡처에 넣지 않는다.

1. 공개 Maven 표본 `research/captures/paired/java-navigation-sample-001`의 IDEA·Rocketbrain 복사본을 사용한다. 두 `App.java`의 SHA-256은 `CD4EFA6EBCBF87D0307D8ABD36ECFB877549068A89E1073F7F73DAFF3843794B`로 일치한다. 원본 IDEA에서 Java 메서드의 Ctrl 호버, Ctrl+클릭, 뒤로 가기를 각각 기록한다.
2. 같은 표본과 viewport에서 등록 0.59.0, 격리 0.124.0을 따로 실행한다. 각 실행에서 실제 편집기 언어, `editor.multiCursorModifier`, Java 엔진 상태, 직접 정의 제공자 결과, 호버 링크, 클릭 목적지, JDT 정의 요청 단계와 로그를 분리한다. 기본 `alt` 설정과 `ctrlCmd` 설정을 모두 시험한다. 전체 클릭 실패가 제스처·제공자·모델·JDT 중 어디서 시작하는지 증거로 결정한다.
3. Enterprise 가져오기는 원본과 격리 후보에서 Clone 창의 계정/기존 Git 인증 선택, 서버·URL 입력, 복제 진행·취소, 프로젝트 열기, 신뢰 승인, Gradle 모듈·소스 루트 로드, 선언 이동까지 각 관문을 분리한다. 외부 주소와 인증 값은 비공개 기록에만 둔다. 실제 새 복제와 기존 작업 사본의 Java 재개를 구분한다.
4. DataGrip과 격리 후보의 중앙 Data Sources 창에서 DuckDB 세 연결 선택지, 미신뢰 프로젝트의 Test Connection 승인·Safe Mode·재시도, MySQL/MariaDB 탐색기 Connect와 결과를 같은 입력으로 비교한다. 로컬 읽기 전용 DuckDB 모드와 원본의 지속 메모리·임의 JDBC URL 동작은 별도 실패/미지원 결과로 기록한다.
5. DataGrip Database Explorer의 Add → Workspace Data Source와 자동 콘솔, 두 소스 `#data_source` JOIN의 결과·오류를 같은 입력으로 비교한다. 원본 메모리 DuckDB와 후보의 제한된 메모리 SQL 결과 차이를 기록한다. SQL 편집기 `Ctrl+Shift+P` Type Info도 같은 열·리터럴·미해결 식에서 팝업 위치·초점·닫기 결과를 분리한다.

버튼 위치, 팝업 구성, 취소·재열기·성공/오류 결과를 각각 검토한 뒤에만 요구사항 원장의 `pairedSameConditions`를 수락한다. 설치 파일 해시, 소스 시험, CI 통과는 이 수락을 대신하지 않는다.
