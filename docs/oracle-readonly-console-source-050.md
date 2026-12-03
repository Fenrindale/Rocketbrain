# Oracle 제한 조회 콘솔 소스 범위

0.50 소스 후보. 기존 중앙 Oracle 데이터 소스는 저장·Test·객체 요약까지만 이어졌다. 이번 변경은 연결된 프로필에서 Query Console을 열고 `Ctrl+Enter` 또는 Run으로 조회한 뒤 중앙 결과 표를 표시한다. 탐색기의 관찰된 일반 테이블을 열면 같은 제한 경로로 읽기 전용 데이터 탭이 열린다. 활성 프로필의 Query Console과 Disconnect는 Database 탐색기 컨텍스트 메뉴에도 연결했다.

실행 가능한 SQL은 **관찰된 일반 테이블**의 `SELECT * FROM SCHEMA.TABLE` 또는 단순 열 목록을 고르는 한 문장뿐이다. 함수 호출·CALL·WITH·JOIN·WHERE·뷰·원격 링크·주석·여러 문장·DDL/DML은 거부한다. 500행 한도와 JDBC 쿼리 제한 시간이 적용된다. `SYS` 계정은 이 경로에서 거부한다. Oracle 서버에는 조회 전에 `SET TRANSACTION READ ONLY`를 요구하고 실패하면 조회를 중단한다. JDBC `setReadOnly` 자체는 강제 경계가 아닌 힌트라는 [Java JDBC 명세](https://docs.oracle.com/en/java/javase/25/docs/api/java.sql/java/sql/Connection.html)와 Oracle의 [읽기 전용 트랜잭션 설명](https://docs.oracle.com/en/database/oracle/oracle-database/19/sqlrf/SET-TRANSACTION.html)을 근거로 했다. 이 제한은 임의 SQL이나 사용자 정의 DB 객체의 부작용이 절대 없다는 보장이 아니다.

콘솔에 단일 문장의 끝 세미콜론을 입력할 수 있지만, 검증 후 JDBC 작업자에는 세미콜론을 뺀 SQL만 전달한다.

비밀번호는 연결을 연 뒤 프로세스 메모리에만 남기고 프로필 저장·응답·원장에는 기록하지 않는다. 프로필 수정·삭제·연결 해제·확장 종료 때 활성 자격 증명을 버리며, 오래된 콘솔의 연결 ID는 재실행을 거부한다. JDBC 드라이버는 사용자가 제공한 로컬 JAR의 정확한 바이트를 승인한 뒤 매 실행 시 다시 확인한다. Oracle 드라이버는 번들에 포함하지 않는다.

검증 범위: Oracle 어댑터·명령 연결의 모의 시험 9건, 기존 SQL Server 회귀 8건, JDBC 원장 5건을 통과했다. 소유한 **모의 Oracle JDBC 드라이버**를 Java 25로 실제 컴파일·실행해 작업자가 읽기 전용 트랜잭션 명령을 SELECT보다 먼저 보내고, 해당 명령이 실패하면 조회를 중단하는 사례를 확인했다. [51계열 소스 원장](datagrip-provider-source-matrix-050.json)은 Oracle의 SQL·결과 단계만 제한된 소스 경로로 갱신한다. 실제 Oracle 서버, Oracle JDBC 배포본, Rocketbrain 설치본 UI, 원본 DataGrip과 같은 화면·입력·결과는 **검증하지 않았다**. 공급자 동일 조건 연결 관문은 **0/357**이다.

실제 Java 작업자 시험은 독립 JDK 25를 `ROCKETBRAIN_TEST_JAVA_HOME`으로 명시했을 때만 실행한다. 일반 `JAVA_HOME`은 이 시험의 버전 보증으로 쓰지 않으며, 명시하지 않은 CI에서는 조건부 건너뜀으로 기록한다.
