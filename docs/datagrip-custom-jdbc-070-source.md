# 사용자 JDBC 드라이버와 데이터 소스: 0.70 소스 범위

2026-12-04. [DataGrip 2026.3 Drivers](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html)와 [Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)를 입력·배치 계약으로 삼았다. 공식 화면은 Drivers의 Class·Driver Files·URL templates와 Advanced 속성, Data Sources의 Driver·URL·User·Password·Test Connection, 왼쪽 목록의 Add·Remove·Duplicate·Go to Driver를 구분한다.

이번 소스 후보는 중앙 Drivers 목록에서 사용자 JAR·추가 JAR·Class·URL 템플릿을 초안으로 만들고 Test·Apply·Cancel·Duplicate·Remove에 연결한다. 저장된 승인 드라이버에서 별도 Data Source를 만들고 URL·사용자·이번 연결의 비밀번호로 Test한 뒤 Apply한다. 저장 소스는 Database Explorer의 연결·카탈로그·조회 경로로 이어진다. 왼쪽 목록의 Alt+Insert, Delete, Ctrl+D와 데이터 소스에서 드라이버로 이동하는 Ctrl+B도 소스에 연결했다. 이 키들은 설치본에서 누른 결과가 아니다.

승인된 JAR의 버전과 클래스패스 지문을 데이터 소스에 고정한다. 드라이버 변경·삭제 후 자동으로 다른 버전에 연결하지 않는다. 변경된 버전은 사용자가 **Use Current Driver Version**을 선택하고 다시 Test·Apply해야 한다. 성공한 Test의 일회성 결과는 정확한 초안·저장 리비전·승인 드라이버에 묶이며, 수정·드라이버 변경·만료 후에는 다시 시험해야 한다. 비밀번호는 설정에 저장하지 않고, 드라이버 URL 템플릿과 데이터 소스 URL에서 자격 정보 형식을 공통으로 거부한다. 독립 앱의 JDBC 연결은 Java에 명시한 JDK를 우선 사용하고, 설정이 없다면 완성된 관리형 JDK를 탐지한다. 임의 JDBC 공급자는 승인된 로컬 JAR로 조회하는 제한 경로이며 DataGrip의 51개 공급자를 모두 지원한다는 의미가 아니다.

`test/custom-driver-dialog-session.test.js`, `test/custom-jdbc-source-dialog-session.test.js`, `test/custom-jdbc-source-adapter.test.js`, `test/jdbc-url-credentials.test.js`, `test/db-java-home.test.js`와 Workbench 화면 시험을 실행했다. H2 2.2.224 JAR로 드라이버 Test·Apply, 별도 소스 Test·Open, 카탈로그·SELECT와 드라이버 재지정의 Test 필수 조건을 실제 JDBC 프로세스에서 확인했다. 같은 읽기 전용 URL의 INSERT는 DB에서 거부됐고, 승인 드라이버 삭제 뒤 소스 재연결도 차단됐다. 이 검증은 H2 표본이며 MySQL·MariaDB나 다른 JDBC 공급자의 전체 동작을 대신하지 않는다.

Advanced 드라이버 속성, 드라이버 버전 UI 목록과 롤백 버튼, SSH/SSL·스키마·옵션의 전체 설정, 원본 DataGrip과 설치본의 동일 조건 화면·키 입력 대조는 남아 있다. 원본·설치본 같은 조건 완료 수는 선택 화면 **0/315**, 공급자 연결 **0/357** 그대로다.
