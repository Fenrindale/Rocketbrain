# 빈 Database Explorer의 빠른 데이터 소스 화면

2026-12-05. Craft Anything CLI의 기존 클린룸 캡처(`datagrip-20261203-recheck.png`, 2026.3 빈 `default` 프로젝트)를 다시 대조했다. 원본은 Database Explorer 제목·도구 버튼 아래에 `Create Data Source`, `Connect to Cloud Provider`, `Explore Demo Databases` 세 그룹을 세로로 놓는다. 선택지는 왼쪽 탐색기 너비를 거의 채우는 버튼이며, 첫 그룹의 PostgreSQL·MySQL·Microsoft SQL Server·All Data Sources와 마지막 그룹의 Demo SQLite가 보인다. 캡처는 정적 화면이므로 버튼을 눌렀을 때의 원본 대화상자와 새 데이터 소스 생성 결과는 관찰하지 않았다.

Rocketbrain은 이전에 같은 선택지를 일반 트리 행으로 렌더링했다. 빈 Explorer 상태를 확장 트리에서 컨텍스트로 전달하고, 독립 앱의 실제 Explorer 트리 영역 위에 그룹별 넓은 버튼을 놓았다. 버튼은 34px 높이·8px 행 간격이며, 데이터 소스가 등록되거나 Java 모드로 전환되면 이 목록을 제거하고 기존 객체 트리를 다시 보인다. PostgreSQL·MySQL·Microsoft SQL Server는 중앙 Data Sources and Drivers 창으로, All Data Sources는 전체 공급자 메뉴로, Demo SQLite는 로컬 예제 생성 명령으로 연결된다. 원본 캡처의 Cloud 세 항목과 Demo PostgreSQL·MySQL은 독립 연결·예제 서버가 아직 없어 비활성 상태로 표시한다. 정상 트리의 DuckDB 프로필도 빈 화면 조건에서 빠지지 않도록 수정했다.

소스 검증: 관련 트리·데스크톱·CSS 화면 모형 테스트 **270/270** 통과, 확장 빌드 통과. 테스트는 그룹 순서, 실제 명령 전달, 상태 전환 뒤 트리 복원, 버튼 너비·간격과 숨겨진 트리의 복원을 확인한다. 이 검사는 설치본에 마우스를 입력한 결과가 아니다. 원본과 Rocketbrain 설치본을 같은 창 크기·프로필에서 비교한 화면·팝업 수락은 잠금 해제 알림 후 수행해야 한다.
