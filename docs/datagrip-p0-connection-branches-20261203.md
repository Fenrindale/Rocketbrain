# DataGrip 2026.3 P0 일곱 공급자의 연결 분기

이 문서는 [공급자별 연결 계약](datagrip-provider-connection-contracts-20261203.json)의 P0 ID `018/019/020/022/023/024/027`에 넣은 **공식 문서 근거의 요구사항**을 읽기 쉽게 정리한다. 일곱 종의 문서 분기 목록은 원본 설치본 관찰이나 Rocketbrain 동작 검증을 뜻하지 않는다. 현재 51개 공급자 × 7개 관문의 동일 조건 비교는 0개이고, P0 계약도 `fully-specified`로 처리하지 않는다.

공식 문서의 연결 유형 19개를 각각 필드·인증·URL·입력 결과 확인 항목에 연결한 [분기별 검수표](datagrip-p0-connection-acceptance-cases-20261203.md)를 별도로 둔다. 직접 본 원본 기본 화면 3개와 아직 관찰하지 못한 유형 선택·결과를 구분한다.

## 진입과 공통 창

일곱 공급자의 전용 연결 문서는 File > New > Data Source와 Database Explorer > New > Data Source에서 공급자를 고르는 흐름을 설명한다. [Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)의 Add에서도 공급자를 고를 수 있다. 일반 소스에는 General·Options·SSH/SSL·Schemas·Advanced 탭이 설명되어 있다. 이 공통 창 설명만으로 공급자마다 모든 세부 컨트롤이 항상 같은 조건으로 표시된다고 확정하지 않는다.

일곱 공급자 모두 Driver 선택, 부족한 드라이버 파일 다운로드 또는 사용자 JAR 등록, 연결 정보 입력, Test Connection, Schemas 범위 선택, OK와 Database Explorer 노드 확인을 별도 단계로 검수한다. [공통 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)의 비밀번호 보관 선택지는 Never(매번 요청)·Until restart(앱 종료까지)·For session(DB 연결 해제까지)·Forever(암호 저장소에 유지)이며 IDE Passwords Settings 진입도 있다. 공급자에 Password 칸이 나타나는 조건은 별도 확인한다. SQLite 전용 문서는 Password·Authentication 컨트롤을 열거하지 않는다. 나머지 여섯 전용 문서에서는 빈 비밀번호와 Set Empty 명령을 구별한다. 공통 Options 탭의 읽기 전용·트랜잭션·스키마 전환·시간대·유휴 연결·인트로스펙션 설정도 후속 설치본 비교 대상이다. [JDBC 드라이버](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html).

[SSH/SSL 설정](https://www.jetbrains.com/help/datagrip/2026.3/configuring-ssh-and-ssl.html)은 SSH 터널 설정과 로컬 포트, SSL 사용·CA/신뢰 저장소·클라이언트 인증서와 키, Require·Verify CA·Full Verification을 다룬다. 각 공급자의 실제 탭·컨트롤 활성 조건과 오류 결과는 별도로 확인해야 한다. SQLite의 로컬 파일 연결에 이 설정이 적용되는지는 전용 문서로 확정하지 않는다.

## 공급자별 연결 유형과 인증

| 공급자 | 공식 문서의 Connection type | 해당 유형의 입력 및 인증 | 별도 경로 |
| --- | --- | --- | --- |
| [MariaDB](https://www.jetbrains.com/help/datagrip/2026.3/mariadb.html) | Default, Unix Socket, URL only | Default: Host·Port(3306)·Database·생성/수정 가능한 URL. Unix Socket: Socket 경로·URL(이 모드의 Database 필드 존재 여부는 미확인). URL only: User·Password·직접 입력한 URL. 문서가 각 유형에서 User & Password와 No auth를 설명한다. | 서버 5–12, 기본 스키마 이외는 Schemas에서 선택. |
| [Microsoft SQL Server](https://www.jetbrains.com/help/datagrip/2026.3/microsoft-sql-server.html) | Default, URL only | Default: Host·Port(1433)·Instance·Database·URL. 전용 문서에는 User & Password·Kerberos·No auth·Domain credentials가 두 유형에서 나열된다. [Windows SSO 튜토리얼](https://www.jetbrains.com/help/datagrip/2026.3/db-tutorial-connecting-to-ms-sql-server.html)은 jTds+Windows credentials를 별도로 설명하며 URL only에서의 제공 여부는 확정하지 않는다. | Microsoft SQL Server와 jTds 드라이버를 구분한다. TCP/IP·방화벽·SQL Server Browser/Instance 조건, Domain 입력과 Kerberos 티켓을 분리한다. |
| [Microsoft SQL Server LocalDB](https://www.jetbrains.com/help/datagrip/2026.3/connecting-to-sql-server-express-localdb.html) | Default, URL only | Default: Instance·Database·URL이며 Host/Port를 이 모드의 필드로 문서화하지 않는다. 두 유형에서 User & Password·Windows credentials·Kerberos·No auth·Domain credentials가 나열된다. | 로컬 Instance 목록, 현재 Windows 사용자 인증, `jdbc:jtds:sqlserver://./...` 예시를 분리한다. |
| [MySQL](https://www.jetbrains.com/help/datagrip/2026.3/mysql.html) | Default, Unix Socket, URL only | Default: Host·Port(3306)·Database·생성/수정 가능한 URL. Unix Socket: Socket 경로·Database. URL only: User·Password·직접 입력한 URL. 문서가 각 유형에서 User & Password와 No auth를 설명한다. | 서버 5.1–9.x. [Windows named pipe](https://www.jetbrains.com/help/datagrip/2026.3/how-to-connect-to-mysql-with-named-pipes.html)는 네 번째 유형이 아니라 Default의 Host 또는 Unix Socket을 쓰는 별도 조리법이다. [Linux Unix socket](https://www.jetbrains.com/help/datagrip/2026.3/how-to-connect-to-mysql-with-unix-sockets.html) 조리법에는 중복 드라이버·Junixsocket JAR·고급 속성이 필요하다. |
| [Oracle](https://www.jetbrains.com/help/datagrip/2026.3/oracle.html) | SID, Service name, TNS, Long, URL only | SID: Host·Port(1521)·SID. Service name: Host·Port·Service. TNS: `tnsnames.ora` 디렉터리의 TNSADMIN·TNS name. Long: 확장 JDBC URL. 다섯 유형에서 User & Password·Kerberos·SYSDBA·SYSOPER·No auth가 나열된다. | Oracle와 구버전 Oracle 드라이버, Thin·OCI·OCI8 전송 모드를 분리한다. OCI 계열은 네이티브 라이브러리를 사용한다. |
| [PostgreSQL](https://www.jetbrains.com/help/datagrip/2026.3/postgresql.html) | Default, URL only | Default: Host·Port(5432)·Database·생성/수정 가능한 URL, 인증은 pgpass·User & Password·No auth. URL only: User·Password·직접 입력한 URL; 이 구간에 문서화된 인증은 User & Password·No auth. | 서버 9.1–19. Kerberos는 인증 드롭다운 항목이라는 근거가 없고 티켓·JAAS/VM options·GSS 설정을 쓰는 별도 조리법이다. |
| [SQLite](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html) | Default, URL only | Default: File·생성/수정 가능한 URL. URL only: 직접 입력한 URL. 전용 문서에는 Authentication 드롭다운이나 Password 필드가 나열되지 않아 해당 항목의 설치본 표시 여부는 미확정이다. | 기존 파일 선택, 새 `identifier.sqlite` 파일 만들기, Explorer로 파일 끌어놓기, WSL UNC 경로·`nolock=1`, `jdbc:sqlite::memory:` URL 예시를 분리한다. |

URL only는 URL을 받은 그대로 사용하며, URL에 넣은 비밀정보는 설정, 데이터 소스 정보나 로그에 평문으로 남을 수 있다. 따라서 URL only 입력·미리보기·저장·로그 결과는 별도 수용 분기다. [공통 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html).

## 설치본에서 남은 확인

원본 DataGrip의 **PostgreSQL Home 빠른 행 → 설정창**을 제한적으로 [관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)했다. Driver PostgreSQL, localhost:5432, User & Password, Database postgres, JDBC URL과 Test Connection·OK·Cancel·Apply가 보였다. 이 기록의 Escape 메시지는 창을 닫지 못했으며, 제목 표시줄 닫기 후 빈 Home으로 돌아왔다. [MySQL·MariaDB 기본 General 화면](datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md)도 별도 격리 프로필에서 직접 촬영했다. 두 공급자의 필드 기본값·배치는 확인했지만 목록 내부 선택과 Cancel·Test·Apply 결과는 확인하지 못했다. 나머지 네 공급자의 원본 설정창과 일곱 공급자의 Driver 다운로드·실제 인증·SSH/SSL·오류·저장/취소·재시작은 아직 관찰하지 않았다.

다음 설치본 비교는 공급자·Connection type·Authentication·드라이버 상태를 고정한 임시 프로필에서 한다. 각 조합마다 (1) 진입 경로와 표시·비활성 컨트롤, (2) 값 편집과 Cancel/Escape/Apply/OK, (3) 잘못된 주소·인증·드라이버·TLS/SSH 또는 SQLite 파일 오류와 잔존 값, (4) Test 성공 후 Explorer·Schemas 결과, (5) 재시작 후 드라이버·스키마·비밀번호 보관을 원본과 Rocketbrain에서 같은 조건으로 기록해야 한다. SQL Server의 드라이버별 Windows credentials 표시, Oracle TNS 및 OCI 실패 경로, LocalDB 인스턴스 검색, SQLite 인증 컨트롤 존재 여부, PostgreSQL URL only의 pgpass 표시가 미확정이다.
