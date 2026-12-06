# HSQLDB 연결 소스 범위 (0.82 후보)

원본 DataGrip의 [HSQLDB 연결 문서](https://www.jetbrains.com/help/datagrip/2026.3/hsqldb.html)는 Local의 Embedded·In-memory·URL only, Remote의 default·URL only 다섯 연결 유형을 설명한다. 이 소스 후보는 그중 **기존 로컬 파일을 여는 Embedded**와 **같은 컴퓨터의 HSQL 프로토콜 서버에 연결하는 Remote default** 두 유형만 연결했다. In-memory는 요청마다 새 JVM이 실행되어 데이터베이스 세션을 유지할 수 없으므로 선택을 막았다. URL only, 새 데이터베이스 생성, 외부 서버, 다른 인증 방식과 자격 정보 저장도 아직 지원하지 않는다.

중앙 Data Sources and Drivers에서 HSQLDB를 선택하고 드라이버 JAR과 Path·Database 또는 Host·Port·Database를 입력한다. Test는 저장하지 않는다. Apply는 승인한 JAR의 SHA-256과 연결 메타데이터를 저장하며 비밀번호는 저장하지 않는다. 저장된 소스를 연결하면 Database Explorer에 관찰한 일반 테이블과 열이 나타난다. 새 Query Console은 관찰한 테이블의 단순 SELECT를 실행하고 공용 읽기 전용 Results 화면에 표시한다. Test·Connect에서는 파일 내용을 해시로 확인하고, 연결 뒤 조회 전후에는 파일 크기와 수정 시각을 확인한다. 감지 가능한 변경이나 저장 소스·연결 식별자 변경 시 현재 요청을 거절한다. 수정 시각과 크기를 그대로 유지한 외부 변경은 조회 단계에서 감지하지 못할 수 있다. [공급자별 원장](datagrip-provider-source-matrix-082.json)은 중앙 제한 경로 9계열, 별도 경로 1계열, 공급자별 경로 없음 41계열로 표시한다.

일회용 테스트 드라이버는 공식 [HSQLDB 2.7.4](https://www.hsqldb.org/index.html)가 안내하는 Maven 배포 경로 `org.hsqldb:hsqldb:2.7.4`에서 로컬 임시 폴더로 받았다. [공식 문서의 라이선스 설명](https://www.hsqldb.org/doc/2.0/)과 Maven POM은 BSD 계열 HSQLDB License를 명시한다. 받은 JAR의 SHA-1은 Maven 배포본의 체크섬 `4aad3c109b5b04927d3bc663bf13535f830401ce`와 일치했고 SHA-256은 `5fab2bb4384ac06b762638c8fa2740c944b8d080e4796c0c6c2af8b90dd4e5ad`였다. 바이너리는 저장소에 넣지 않았다.

소스 시험에서 중앙 창의 Remote→Test→Apply→Local 전환→Cancel, 저장 소스의 Connect·Edit·Duplicate·콘솔·테이블 결과 연결을 확인했다. 같은 JDK 25에서 HSQLDB 2.7.4로 일회용 파일 데이터베이스와 로컬 서버를 각각 생성해 Test→Explorer 테이블·열→SELECT 결과를 검사했다. 파일 경로에서는 읽기 전후 데이터베이스 파일 해시가 같았고, 서버 프로세스는 시험 종료 후 정리했다. 대화상자·탐색기·Workbench를 포함한 소스 시험 288건과 실드라이버 통합 시험 2건이 통과했다. 원본 IntelliJ·DataGrip 화면과 Rocketbrain **설치본의 동일 입력 비교는 0건**이며, 이 문서의 소스 시험을 설치본 동등성으로 계산하지 않는다.
