# H2 중앙 데이터 소스 소스 후보

공식 [DataGrip H2 연결 절차](https://www.jetbrains.com/help/datagrip/h2.html)의 중앙 **Data Sources and Drivers → H2 → General** 진입점과 Remote, In-memory, Embedded, URL only 선택지를 기준으로 구현했다. 이 기록은 소스 경로와 소유 테스트 DB의 실행 근거다. 원본 DataGrip과 Rocketbrain 설치본의 같은 입력·화면 대조는 아직 없다.

## 현재 경로

- Remote: 로컬 호스트 TCP와 단순 DB 이름만 허용한다. 기본 포트 9092이며 기존 DB만 읽기 전용으로 연다.
- Embedded: 기존 로컬 `.mv.db` 파일만 허용한다. 파일의 실제 경로와 SHA-256을 연결 전 승인받는다. 열린 뒤 파일 바이트가 바뀌면 다음 조회를 거부하고 재승인을 요구한다.
- URL only: 로컬 TCP 또는 기존 로컬 파일의 제한된 JDBC URL만 받는다. `IFEXISTS=TRUE;ACCESS_MODE_DATA=r`가 필요하고 URL에 자격 증명·`INIT`·자동 서버·암호화·파일 잠금 옵션을 넣을 수 없다.
- In-memory: 화면에 이유와 함께 비활성화했다. 현재 JDBC 작업자는 Test와 후속 조회마다 별도 JVM을 쓰므로 동일한 인메모리 DB를 유지할 수 없다. **지속 세션 작업자**와 연결 수명 계약을 마련한 뒤 구현해야 한다.
- Driver: 사용자가 고른 로컬 `org.h2.Driver` JAR의 SHA-256을 검사하고 정확한 파일에 대해 실행 승인을 받는다. 자동 다운로드는 없다. H2 DB 파일/서버도 별도 신뢰 승인을 받는다. 암호는 프로필에 저장하지 않는다.
- Test, Apply, Cancel과 저장 프로필 재열기·연결 해제, 탐색기의 일반 테이블·열, 중앙 읽기 전용 결과를 연결했다. SQL 콘솔은 관찰된 일반 테이블의 단순 열 SELECT, 단순 WHERE와 ORDER BY까지만 받는다. 함수, 조인, 뷰, 스크립트, 셀 편집은 지원하지 않는다. 한 결과는 최대 500행이다.

[H2 공식 URL/읽기 전용 설명](https://h2database.com/html/features.html)은 기본 Embedded URL이 새 DB를 만들 수 있고, `IFEXISTS`와 `ACCESS_MODE_DATA=r`가 이를 제한함을 명시한다. [H2 보안 문서](https://www.h2database.com/html/security.html)에 따라 DB 안의 Java alias나 서버 확장은 단순한 JDBC 읽기 전용 설정만으로 샌드박스가 되지 않는다. 따라서 파일 해시·서버 신뢰 승인과 좁은 SQL 문법은 위험을 줄이는 장치이며, 신뢰하지 않는 H2 파일이나 서버에 대한 안전 보증은 아니다.

독립 감사의 H2 2.2.224 비교에서 Java alias가 든 폐기 가능한 DB를 H2 Shell의 읽기 전용 URL로 열어 alias를 직접 `SELECT` 호출했을 때 호스트 표시 파일이 생성됐다. Rocketbrain의 제한된 콘솔은 이 직접 함수 호출을 거부했고 같은 DB의 카탈로그·허용 SELECT에서는 alias가 실행되지 않았다. 파일 해시 확인과 JDBC 연결 사이에 파일을 교체할 수 있는 경쟁 조건은 남는다. 따라서 Embedded는 **명시적으로 신뢰한 로컬 DB의 제한된 조회**로만 취급하며, 악성 DB 코드 격리나 실행 차단을 주장하지 않는다.

## 실행 근거와 남은 관문

H2 2.2.224 공식 JDBC JAR(SHA-256 `b9d8f19358ada82a4f6eb5b174c6cfe320a375b5a9cb5a4fe456d623e6e55497`)을 Maven Central에서 받고 게시된 `.sha512`와 대조했다. 소유한 폐기 가능 DB 파일과 기본 설정의 loopback TCP 서버에서 Embedded, Remote, URL only(file)의 Test→Apply→탐색→SELECT가 통과했다. Embedded 파일은 조회 전후 SHA-256이 같았다. 테스트 자산은 무시되는 `research/captures/h2-provider-057/`에 있다. 실행 명령과 범위는 `test/h2-provider.integration.test.js`에 보존했다.

소스 시험, 실제 JDBC 시험, 번들 빌드만 완료했다. Windows 잠금으로 원본 DataGrip과 Rocketbrain 설치본의 직접 비교는 하지 않았고, 공급자 51개 계열의 같은 조건 설치본 연결 관문은 **0/357** 그대로다. H2는 제한된 중앙 소스 경로 한 계열로만 표시한다. [기계 원장](datagrip-provider-source-matrix-057.json).
