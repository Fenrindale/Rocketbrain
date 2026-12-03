# DataGrip 연결 계약: P2 Apache Cassandra (2026-12-03)

[공급자 연결 원장](datagrip-provider-connection-contracts-20261203.json)의 `004` Apache Cassandra는 [공식 DataGrip 2026.3 문서](https://www.jetbrains.com/help/datagrip/2026.3/apache-cassandra.html)에 **default와 URL only 두 연결 유형**이 적혀 있다. default는 Host·Port(문서값 9042)·Keyspace·URL을 사용하고, URL only는 URL 직접 입력과 User·Password 절차가 있다. 인증 목록은 두 유형 모두 User & Password·No auth다. URL only의 URL은 설정·로그에 평문으로 남을 수 있다.

공식 문서에는 `requesttimeout`, `connecttimeout`, `localdatacenter`, `consistency` 등을 JDBC URL 매개변수로 지정하는 절차가 있다. 별도 [SSL 절차](https://www.jetbrains.com/help/datagrip/2026.3/how-to-connect-to-cassandra-with-ssl.html)는 드라이버 1.3 이상, Advanced의 truststore·keystore VM 옵션, URL의 `sslenabled=true`를 요구한다. SSL은 별도 Connection type으로 세지 않았다.

두 유형에 메뉴·필드, 인증, URL 편집, Test·Apply·OK·Cancel·Escape, 오류·성공·재시작의 **10개 검수 질문**을 뒀다. 문서에 명시된 Test Connection, Schemas의 추가 keyspace 선택, OK 후 Database Explorer 표시와 설치본에서 실제 눌렀을 때의 결과를 분리했다. 원본과 Rocketbrain의 동일 조건 비교는 수행하지 않았으며 각 질문은 `installedOriginalResult=not-observed`, `installedRocketbrainResult=not-compared`다.
