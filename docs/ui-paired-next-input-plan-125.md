# 0.125 원본·설치본 동일 입력 순서

Windows 잠금 해제 **완료 통지 후** [창·PID 확인과 Craft Anything CLI 절차](clean-room-cli-paired-observation.md)를 사용한다. 원본 IntelliJ IDEA 2026.3·DataGrip 2026.3, 등록 Rocketbrain 0.59.0, 격리 후보 `D:\Rocketbrain-CodeOSS\qa-install-01250-source\Rocketbrain.exe`(Desktop 0.125.0, 확장 0.276.0)을 구분한다. 비공개 Enterprise 주소·계정·소스 내용은 공개 캡처에 넣지 않는다. 기존 [0.124 입력 계획](ui-paired-next-input-plan-124.md)의 Workspace Data Source, SQL Type Info, Data Sources 분기도 그대로 검사한다.

1. 같은 공개 Maven 표본을 원본 IDEA, 등록 0.59.0, 격리 0.125.0에서 연다. [분리 진단](java-ctrl-click-diagnostic-125.md)으로 Ctrl 호버·실제 Ctrl+클릭·뒤로 이동을 기록한다. 등록 앱의 실패를 먼저 재현한 뒤 편집기 Java 언어, 유효 `editor.multiCursorModifier`, JDT 시작 상태, 요청 로그, 직접 정의 제공자 결과를 분리한다. 직접 정의 요청은 마우스 입력 뒤 한 번만 실행한다.
2. 원본 IDEA Settings > Version Control > GitHub에서 SSH 복제 선택을 바꾸고 Apply·Cancel·재열기를 관찰한다. 같은 Enterprise 계정의 저장소 선택, SSH 키 실패/성공, Clone→Trust→Gradle/JDT→선언 이동을 후보에서 비교한다. 직접 URL/HTTPS와 계정 저장소 SSH를 다른 분기로 기록한다.
3. 원본 DataGrip과 격리 후보에서 Settings > Database > Data Editor and Viewer의 페이지 탐색 위치 네 값을 하나씩 적용한다. 열린 테이블 그리드와 새로 연 테이블, SQL 질의 결과 그리드의 실제 버튼 위치·포커스·페이지 크기 목록·Cancel·재시작을 비교한다. MySQL과 MariaDB를 따로 기록한다.
4. 원본 DataGrip Explorer에서 테이블·뷰 둘을 선택해 Tools > Scripted Extensions > Generate POJOs.groovy를 실행한다. 후보의 다중 선택, 폴더 선택·취소, 파일 충돌, 생성된 Java 필드와 일부 실패 결과를 같은 일회용 객체로 대조한다.
5. [별도 여섯 화면 계약](datagrip-six-screen-contracts-125.md)의 Confirm Drop·프로젝트 분석·JDBC 로그·인트로스펙터 진단·Generate·Notifications에서 진입 위치와 창·취소·성공을 기록한다. 이 화면의 42개 후보 관문은 기존 P0 화면 322개와 별개다.

버튼 위치, 팝업 구성, 키·포인터 결과와 실패·재열기 상태가 원본과 후보에서 같은 입력으로 확인될 때만 해당 관문을 수락한다. 소스 시험, 설치 파일 해시, 입력 API 성공 반환은 화면 수락으로 세지 않는다.
