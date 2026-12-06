# 0.126 원본·설치본 동일 입력 계획

Windows 잠금 해제 **완료 통지 후** [정확한 창·PID 확인과 Craft Anything CLI 기록 절차](clean-room-cli-paired-observation.md)를 따른다. 원본 IntelliJ IDEA 2026.3·DataGrip 2026.3, 등록 Rocketbrain 0.59.0과 0.126 격리 후보를 서로 다른 제품·버전으로 기록한다. 원본 코드·바이너리·리소스는 읽지 않는다. 공개 합성 Maven 프로젝트와 소유 일회용 MySQL/MariaDB 테이블을 사용하며 Enterprise 주소·계정·소스 내용은 공개 캡처에 넣지 않는다.

1. 등록 0.59.0의 사용자 보고 Ctrl+클릭 실패부터 재현한다. 같은 공개 `java-navigation-sample-001`의 호출 위치를 원본 IDEA와 0.126 후보에 맞춘다. Ctrl 호버의 링크·선언 미리보기, 실제 클릭 뒤 이동과 Back, 편집기 Java 언어·유효 modifier·JDT 상태·정의 요청 로그를 구분한다. [분리 진단](java-ctrl-click-diagnostic-125.md)의 직접 정의 요청은 클릭 뒤 별도로 한 번만 실행한다.
2. IDEA `Settings > Version Control > Git`에서 실행 파일 경로 입력, Browse 취소, 잘못된 경로 Test, 정상 Test, Test 중 경로 변경, Settings Apply·Cancel·재열기를 관찰한다. Windows Git과 WSL Git 프로젝트 경로는 별도 분기다. GitHub/Enterprise 계정의 SSH 복제 선택과 Clone→Trust→Gradle/JDT 결과도 별도로 관찰한다. 계정 저장소 SSH와 직접 URL/HTTPS 복제를 섞어 판정하지 않는다.
3. IDEA `Settings > Build, Execution, Deployment > Build Tools > Maven > Runner`에서 JRE 기본값·다른 JDK·잘못된 경로·Apply·Cancel·재열기와 Maven 목표의 실행 JVM을 본다. `Maven > Importing > JDK for importer`는 **다른 요구사항**으로 남겨 원본 진입·선택·가져오기 JVM을 관찰한다.
4. DataGrip `Settings > Database > Data Editor and Viewer`에서 편집기 내 결과 페이지 기본값과 페이지 탐색 위치 네 선택지를 하나씩 적용·취소·재열기한다. 테이블, 일반 SQL 결과, SQL 파일 아래 결과의 화면 위치·페이지 이동·크기·Go to Row를 나눠 본다. 원본의 서버 fetch와 후보의 캡처된 행 탐색을 별도 기록한다.
5. 같은 설정의 **Submit changes immediately**를 기본 꺼짐, 켜짐 뒤 새 단일 셀 편집, 이미 쌓인 초안, Tx:Auto, Tx:Manual, 서버 충돌→초안 폐기→다음 편집 순서로 확인한다. MySQL과 MariaDB의 일회용 테이블에서 데이터와 트랜잭션 상태를 직접 읽어 비교한다. 행 추가·삭제·다중 셀은 별도 요구사항으로 기록한다.
6. DataGrip에서 셀 선택 뒤 빠른 작업 팝업, Related Rows·URL·파일 URI별 활성 조건, More의 비활성화·사용자 지정 진입, Settings Apply·Cancel·재열기를 관찰한다. 0.126 후보의 셀 위치·팝업 열림·F4·Esc·하단 메뉴 뒤집기·비신뢰 작업 공간 표시를 같은 입력으로 비교한다.
7. [0.125 계획](ui-paired-next-input-plan-125.md)의 복수 POJO 생성, 별도 여섯 화면, Workspace Data Source, SQL Type Info도 유지한다.

한 번의 키·포인터 전송과 화면 캡처만으로 통과시키지 않는다. 원본과 후보의 진입 위치, 팝업 구조, 선택·취소, 오류·성공, 재열기 결과를 같은 조건에서 확인한 뒤 해당 관문을 갱신한다. 현재 동일 입력 수락 건수는 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이다.
