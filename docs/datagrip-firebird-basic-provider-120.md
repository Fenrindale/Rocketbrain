# Firebird Basic 연결 경로, 소스 및 실서버 확인

2026-12-05. 이 문서는 Firebird 한 공급자 계열의 새 경로만 기록한다. DataGrip 2026.3은 Firebird를 [Basic Support](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)로 분류하며, 이 수준에서는 JDBC 메타데이터로 보이는 객체와 기본 SQL 강조를 제공한다. 원본 DataGrip 화면과 Rocketbrain 설치본의 동일 입력 대조는 아직 수행하지 않았다.

## 구현된 경로

- `Other > Firebird` 또는 Drivers의 Firebird를 골라 중앙 Data Sources 창의 초안을 열 수 있다. General의 Host, Port, Database, User, Password와 Advanced의 로컬 Jaybird JAR을 편집한다. URL은 `jdbc:firebird://host:port/database`로 계산된다. [Jaybird 공식 설명서](https://firebirdsql.github.io/jaybird-manual/jaybird_manual.html)는 같은 TCP 형식과 `org.firebirdsql.jdbc.FBDriver`를 명시한다.
- Test는 연결만 검사하며 저장하지 않는다. Apply는 비밀번호 없이 프로필과 승인한 JAR의 해시를 저장한다. Cancel은 적용되지 않은 수정만 버린다. 드라이버 실행 및 접속 대상에 각각 명시적 승인을 받는다.
- 접속 대상 승인 창은 검증된 TLS/SSH가 없고 서버 신원을 검증하지 않으므로 연결이 암호화됐다고 가정하면 안 된다고 알린다. 두 Connect가 겹치거나 연결 해제가 실행되면 뒤늦게 끝난 이전 응답은 활성 소스를 되살리지 못한다.
- 저장한 소스는 Database Explorer에 나타난다. Connect, Disconnect, F4 콘솔, 테이블·뷰 열기, 열 메타데이터, Ctrl+Enter 결과 패널 경로를 연결했다. 임의 SQL이 아닌, 관찰한 테이블·뷰에 대한 단일 단순 `SELECT`만 허용하며 결과는 500행으로 제한한다.
- `SELECT` 제한은 콘솔에서 받는 **구문과 사용 범위**일 뿐, 데이터 변경을 막는 보안 경계가 아니다. [Jaybird의 `setReadOnly`](https://firebirdsql.org/docs/drivers/java/3.0.x/docs/org/firebirdsql/jdbc/FBConnection.html)는 최적화를 위한 힌트로 설명되며, Firebird의 [자율 트랜잭션과 외부 코드](https://firebirdsql.org/file/documentation/chunk/en/refdocs/fblangref50/fblangref50-transacs.html)는 일반 트랜잭션 롤백 밖에서 효과를 낼 수 있다. 관찰한 뷰도 서버 측 코드를 호출할 수 있으므로, 이 경로에는 최소 권한 DB 계정을 사용해야 한다.
- Firebird 지원 표시는 `Basic`이다. URL only, 네이티브/임베디드 연결, SSH/TLS 옵션, 암호 저장, 쓰기 그리드, 여러 스키마 선택, 공급자별 검사·자동완성은 이 경로의 범위 밖이다. 따라서 `DG-PROV-CONNECT-037`의 7개 관문이나 전체 공급자 동등성을 완료로 바꾸지 않는다.

## 검증

- 공식 Firebird 5.0.4 Windows x64 ZIP과 공식 Jaybird 6.0.7 ZIP을 별도 D 드라이브 시험 폴더에 받았다. GitHub 릴리스 API SHA-256과 내려받은 파일 SHA-256이 각각 `01e844fce4d5f53272a76205dbc3a1ba4b782ab8e8eadcd808cdbccd9ce13b72`, `137cfb70e260ddde7d5b5459651897226a06d861e3256133834675798261a18b`로 일치했다. Firebird는 시스템 서비스 등록 없이 `127.0.0.1`의 임시 포트에서 응용 프로그램으로 실행했다. 독립 시험 DB에는 `EVENTS` 테이블과 `EVENT_V` 뷰를 만들었다.
- 실제 Jaybird JAR과 Firebird 서버에서 잘못된 암호 거부, Test, Apply 후 프로필 복원, 테이블·뷰 JDBC 메타데이터, 열 조회, 테이블 열기, 콘솔 `SELECT`, 직접 `UPDATE` 구문 거부, Disconnect를 검증했다. 서버 측 부작용이 전혀 없다는 보장은 검증하지 않았다. `test/firebird-provider.integration.test.js`는 환경 변수가 없으면 조건부 건너뛰며, 자격 증명은 저장소에 넣지 않는다.
- 새 공급자 및 인접 경로를 포함한 집중 테스트는 71/71 통과했다. `node scripts/build.js`가 확장·워크벤치 코드를 컴파일했다. 실제 Rocketbrain 설치본의 버튼 입력과 원본 DataGrip 화면 비교는 Windows 잠금 해제 안내 후 별도로 확인해야 한다.

이 추가 경로로 소스 어댑터가 있는 공급자 계열은 11에서 12가 되고, 전용 중앙 경로가 없는 계열은 39에서 38로 줄었다. 이 수는 연결 경로의 존재만 뜻한다. [기존 0.114 감사](datagrip-provider-source-audit-115.md)의 당시 집계는 그대로 보존한다.
