# Desktop 0.497.0: 다른 컴퓨터의 서버에 연결하기

지금까지 PostgreSQL은 이 컴퓨터의 서버이거나, CA 파일로 인증서를 끝까지 확인할 수 있는 서버에만 연결할 수 있었다. H2, HSQLDB, Derby, CockroachDB는 이 컴퓨터의 서버만 받았고, SQL Server는 스스로 서명한 인증서를 쓰는 서버를 받지 않았다. 대문자나 `-`가 있는 이름과 URL의 옵션은 거절했고, JDBC로 여는 엔진은 연결할 때마다 비밀번호를 물었다.

## 하는 일

다른 컴퓨터의 서버

- PostgreSQL과 CockroachDB의 SSH/SSL 탭에 `Use SSL`, `CA file`, `Mode`(`Require`, `Verify CA`, `Full Verification`)가 있다. `Use SSL`을 켜면 원본처럼 `Require`로 시작한다. `Require`는 암호화만 하고 서버를 확인하지 않으며, 창이 그렇게 말한다. `Verify CA`는 인증서를, `Full Verification`은 서버 이름까지 확인한다. 이 두 방식에서 CA 파일을 비우면 자바 런타임의 인증서로 확인한다.
- CA 파일은 어느 방식에서나 고를 수 있고, 방식을 바꿔도 남는다. `Require`에서는 쓰지 않으며, 그 말도 창에 나온다.
- 다른 컴퓨터의 이름을 적고 아무것도 고르지 않으면 연결하지 않는다. General과 SSH/SSL에 고르라는 문장이 나오고, SSH/SSL에는 `Connect Without SSL` 버튼이 있다. 고르기 전에는 Test도 Apply도 그 문장으로 거절한다.
- SQL Server의 SSH/SSL 탭에 `Trust server certificate`가 있다. 끄면 전처럼 인증서를 확인한다.
- H2, HSQLDB, Derby는 다른 컴퓨터의 이름과 주소를 받는다. 이 셋은 암호화하지 않는다.
- 다른 컴퓨터로 가는 연결이 암호화되지 않거나 서버를 확인하지 않으면 General에 노란 문장이 늘 있다. H2, HSQLDB, Derby, CockroachDB는 연결 전의 승인 창에도 같은 문장이 있다.
- Oracle은 서버가 원할 때만 암호화한다. Firebird는 서버가 3보다 오래되었거나 암호화를 꺼 두지 않았으면 암호화한다. 둘 다 서버를 확인하지는 않는다. 다른 컴퓨터를 적으면 General에 그 문장이 나온다.
- 이 컴퓨터는 `localhost`, `127.0.0.1`, `::1`이다. 새 소스의 Host는 모든 엔진에서 `localhost`다.
- 이미 저장한 소스는 뜻이 그대로다. 전의 `loopback`은 지금도 이 컴퓨터만 뜻하고, 전의 확인하는 연결은 `Full Verification`이다. 전에 받던 CA 파일의 자리도 그대로 받는다.

새 소스의 처음 값

- 이름은 원본처럼 붙는다. SQL Server와 Oracle은 `@localhost`, H2는 `default@localhost`, CockroachDB는 `defaultdb@localhost`, HSQLDB는 `HSQLDB (Local)`, Derby는 `Apache Derby (Embedded)`다. Oracle의 SID는 `XE`, H2의 데이터베이스는 `default`다. HSQLDB는 Embedded로 시작한다.
- 같은 이름이 있으면 뒤에 ` [2]`, ` [3]`이 붙는다. 새 소스, 복제, 템플릿, 클립보드에서 만든 소스가 모두 같다.
- HSQLDB와 Derby의 드라이버 이름은 `HSQLDB (Local)`, `HSQLDB (Remote)`, `Apache Derby (Embedded)`, `Apache Derby (Remote)`다. 칸의 순서는 경로(또는 Host와 Port), Authentication, User, Password와 Save, Database다. `If Exists`는 켜진 채로, `Create Database`는 꺼진 채로 고정되어 있다. 이 프로그램은 없는 데이터베이스를 만들지 않기 때문이다.

이름과 URL의 옵션

- PostgreSQL과 CockroachDB의 데이터베이스와 스키마 이름에 대문자, `-`, `.`, 가운데의 빈칸을 쓸 수 있다. 서버가 허락하는 63바이트까지다. SQL Server의 데이터베이스 이름도 빈칸과 점을 받는다.
- PostgreSQL의 URL only는 `?` 뒤의 옵션을 받는다. `sslmode`, `sslrootcert`, `currentSchema`는 창의 칸에 나타나고, 그 칸은 URL에서만 고친다. `connectTimeout`, `ApplicationName`처럼 드라이버에 그대로 가는 것은 URL에 남는다.
- 서버 이름의 가운데에 `_`가 있어도 받는다(`build_pc`, `shop_db.example.test`). 이제 ClickHouse도 받는다. 그 드라이버가 이런 이름을 받지 못하면 드라이버의 말이 나온다.
- Firebird의 Database는 서버의 별칭이나 서버에 있는 파일의 경로다. 빈칸, 대문자, 한글, `\`, `.fdb`가 아닌 확장자를 쓸 수 있다. 드라이버는 이 이름을 적힌 그대로 서버에 보낸다. `?`와 `;`, 앞뒤의 빈칸, 경로가 아닌 이름의 `:`만 거절하고, 그렇게 말한다.
- ClickHouse의 데이터베이스 이름에도 빈칸, `-`, `.`, 한글을 쓸 수 있다. URL에는 퍼센트 부호로 바꾸어 넣고, SQL에는 따옴표 안에 넣는다. `? # ; & = % / \`는 거절한다.
- 새 드라이버(42.7.15)에 생긴 `requireAuth`, `scramMaxIterations`, `flushCacheOnDdl`, `reWriteBatchedInsertsSize`도 받는다.
- 모르는 옵션은 이름을 대며 거절한다. 대소문자가 다르면 바른 이름을 알려 준다. 두 번 적은 것도 거절한다.
- 파일을 읽거나 쓰는 옵션, 자바 클래스를 돌리는 옵션, 비밀번호가 든 옵션은 까닭을 대며 거절한다(`loggerFile`, `socketFactory`, `sslfactory`, `sslpasswordcallback`, `authenticationPluginClassName`, `passfile`, `sslkey` 등). H2의 `INIT`도 그대로 막혀 있다.
- URL로 새 PostgreSQL 소스를 만들 때 옵션이 있으면 URL only가 되어 옵션이 남는다. HSQLDB와 H2는 URL이나 파일로 만들면 그 데이터베이스를 그대로 연다. 전에는 HSQLDB의 `shop.script`가 `shop/test`가 되었고 H2의 파일은 거절되었다.
- URL로 MySQL이나 MariaDB 소스를 만들 때 `sslMode=VERIFY_IDENTITY`(MariaDB는 `verify-full`)는 SSH/SSL의 칸에 남는다. SQL Server의 `trustServerCertificate=true`도 그렇다. 창에 담을 자리가 없는 TLS 옵션은 이름을 대며 거절한다. MySQL의 `REQUIRED`와 `VERIFY_CA`, 인증서 파일의 옵션, ClickHouse와 Derby의 `ssl`이 그렇다. 전에는 말없이 빠져서 암호화하지 않는 소스가 되었다.
- 창이 보여 주는 URL은 그대로 붙여 넣을 수 있다. SQL Server의 `{My Shop}`처럼 중괄호에 든 이름과, H2, HSQLDB, Derby의 빈칸이 있는 이름이 그렇다. 이름의 `%`는 `%25`로 적으라고 말한다.
- 자기 드라이버의 URL에 든 비밀번호는 쉼표, 괄호, `/` 뒤에 있어도 알아보고 저장하지 않는다(`(host=…,password=…)`, `/USER=…,PASSWORD=…`). 드라이버의 URL 틀도 같다. 전에 저장한 소스는 그대로 읽히고, 다시 저장할 때 비밀번호를 빼라고 말한다.
- URL에 적은 `socketTimeout`은 콘솔에도 간다. 값이 이 프로그램이 짧은 질의에 쓰는 10초와 같아도 그렇다.
- 옵션이 남아 있으면 URL only에서 default로 바꿀 수 없다. 바꾸면 옵션이 사라지기 때문이다.

이름

- PostgreSQL의 행 수 추정(`Estimate PostgreSQL Query Plan`), 측정과 비교, 검토를 거치는 셀 편집이 서버가 가질 수 있는 모든 이름을 받는다. 스키마, 표, 열, 키가 모두 그렇다. 대문자, 빈칸, 점, 따옴표, 퍼센트, 줄바꿈, 한글이 들어가도 된다. 전에는 소문자 이름만 받았고, 셀 편집은 다른 이름의 열을 말없이 뺐다.
- 추정할 문장은 서버의 규칙으로 읽는다. 따옴표가 없으면 소문자 이름이다. `Orders`는 `orders`이고, 대문자 표는 `"Orders"`로 적는다. 스키마를 적었을 때도 같은 규칙으로 소스의 스키마와 비교한다. 따옴표 안의 `"*"`는 그런 이름의 열이고 `*`는 모든 열이다.
- `user`나 `order`처럼 서버가 이름으로 읽지 않는 낱말은 따옴표 안에 적으라고 말한다. 스키마와 점 뒤에서는 서버가 이름으로 읽으므로 `public.user`는 그대로 받는다. 빈 이름, 63자가 넘는 이름, 별칭, 함수, 주석, `U&"…"`는 전처럼 거절한다.
- 한 글자를 1바이트로 두는 데이터베이스(WIN1252 등)는 따옴표 없는 `ÜBER`를 `über`로 읽는다. UTF-8에서는 `Über`다. 그래서 이런 이름은 서버에게 물어 보고, 다르게 읽으면 따옴표를 쓰라고 말한다.
- 서버는 63바이트가 넘는 이름을 말없이 자른다. 여기서는 적은 이름을 그대로 비교하므로 잘린 이름의 다른 표가 열리지 않는다. URL에 `stringtype=unspecified`나 `preferQueryMode=simple`이 있어도 그렇다.
- 추정과 측정에서 줄바꿈이 든 이름은 파일의 줄 끝이 CRLF여도 같은 이름이다. 줄 끝의 두 글자를 `\n` 하나로 읽는다.
- 셀을 바꾸기 전의 확인 창, 측정의 검토, 드라이버의 승인 창은 이름을 한 줄로 보여 준다. 줄바꿈과 글의 방향을 바꾸는 글자는 `\u000a`처럼 적는다. 이름이 확인 창의 다른 줄처럼 보이지 않게 하려는 것이다.
- 추정이나 셀 편집이 거절되면 까닭이 그대로 나온다. 전에는 어느 것이나 드라이버와 연결 설정을 보라는 말만 나왔다.
- PostgreSQL과 CockroachDB의 스키마 칸은 따옴표, 쉼표, 앞뒤의 빈칸이 든 이름도 받는다. 데이터베이스 이름의 규칙은 그대로다.
- UTF-8이 아닌 데이터베이스(EUC_KR, WIN1252 등)에서도 한글이나 움라우트가 든 스키마에 연결한다. 드라이버는 URL의 스키마를 UTF-8로 먼저 보내는데, 그런 데이터베이스는 그것을 다른 글자로 읽거나 연결을 거절한다. 그래서 이런 스키마는 연결한 뒤에 정한다.
- 함수와 이름이 같은 표(`nextval`)나 이름에 `\`가 있는 표도 Database Explorer에서 열린다. 허용하는 것은 표 하나를 모두 읽는 우리 문장뿐이다. 직접 적은 질의에서는 이런 이름을 전처럼 막는다. PostgreSQL은 `(값)."nextval"`처럼 괄호 없이도 함수를 부르기 때문이다.
- H2, HSQLDB, Derby, CockroachDB, SQL Server의 표는 이름에 탭이나 줄바꿈이 있거나 128자가 넘어도 열리고 열이 보인다. Oracle의 표는 소문자, 빈칸, 한글, 예약어, `GET_LOCK` 같은 함수의 이름, `\`가 있는 이름도 다른 표처럼 열린다. 전에는 그런 줄에 여는 명령이 없었다.
- `Full-text Search`는 PostgreSQL, CockroachDB, Oracle, H2, HSQLDB, Derby, Firebird에서 서버가 글자를 바꾸어 읽을 이름을 따옴표 안에 적는다. 전에는 PostgreSQL의 `Orders`를 따옴표 없이 적어, 표가 없다는 오류가 나거나 `orders`라는 다른 표를 찾았다. ClickHouse에서는 이름의 `\`를 두 번 적고, 표를 여는 문장도 그렇다.

비밀번호

- `Save` 칸의 네 선택(`Never`, `Until restart`, `For session`, `Forever`)이 SQL Server, Oracle, H2, HSQLDB, Derby, CockroachDB, Firebird, ClickHouse, PostgreSQL, 자기 드라이버로 만든 소스에 모두 있다. 비밀번호는 편집기의 비밀 저장소나 메모리에만 있다. 무엇을 골랐는지는 이 컴퓨터에 프로젝트마다 하나로 둔다. 같은 프로젝트를 다른 창이나 다른 워크스페이스에서 열어도 같다. 프로젝트 파일로 나갈 수 있는 프로필에는 아무것도 적지 않는다.
- 저장한 소스의 `Password` 칸에 새 비밀번호를 적으면 그것도 바꾼 것이다. `Apply`가 켜지고, `Apply`나 `OK`가 그 비밀번호를 보관한다. `Never`를 골랐으면 보관하지 않는다.
- 저장한 비밀번호가 있으면 묻지 않고 연결한다. 없으면 묻고, 서버가 받아들인 뒤에 고른 만큼 보관한다.
- 서버가 이름이나 비밀번호를 거절하면 서버가 한 말을 보여 주며 다시 묻는다. 거절된 비밀번호는 지우지 않지만, 새것이 받아들여지거나 `Test Connection`에서 서버가 그것을 다시 받아들이기 전에는 쓰지 않는다. 소스의 이름을 바꿔도 마찬가지다. 서버가 꺼져 있는 것처럼 비밀번호와 상관없는 실패에는 묻지 않는다.
- `For session`은 연결을 끊을 때 끝난다. 다른 소스가 그 연결의 자리를 가져가도 끝난다.
- 비밀번호를 적지 않고 `OK`를 눌러도 창은 닫히고 소스는 저장된다. 처음 연결할 때 묻는다.
- 비밀번호는 적은 곳으로만 간다. 서버, 포트, 사용자, TLS 선택이 바뀌면 다시 묻는다. 같은 서버의 다른 데이터베이스에는 그대로 쓴다. 복제한 소스도 같은 서버를 가리킬 때만 비밀번호를 함께 가져간다. 원본의 칸에 적고 아직 저장하지 않은 비밀번호도 그렇다. 보관한 비밀번호 옆에는 어디에 적은 것인지가 함께 있다. 다른 창이나 다른 버전, 사람의 손이 기록 속의 주소를 바꾸었으면 그 비밀번호를 보내지 않고 다시 묻는다. 연결하는 동안 주소를 바꾸어 저장해도, 그때 적은 비밀번호가 새 주소의 것이 되지 않는다. H2의 URL only와 자기 드라이버로 만든 소스는 URL이 한 글자라도 바뀌면 다시 묻는다. 그 URL이 같은 서버를 가리키는지 확실히 알 수 없기 때문이다.
- 새 PostgreSQL 소스를 비밀번호와 함께 저장할 때 드라이버 JAR의 승인을 한 번만 묻는다. `Test Connection`에서 승인한 것은 5분 동안 그 초안에 남아, 다시 시험하거나 `OK`를 눌러도 묻지 않는다. 저장한 소스는 드라이버, 서버, 보호 방식이 그대로면 시험할 때 묻지 않는다. 셋 중 하나가 바뀌면 다시 묻는다.
- 전부터 있던 소스는 `Never`로 남아 전처럼 묻는다. PostgreSQL이 전에 저장한 비밀번호는 같은 자리에서 그대로 읽는다.

연결이 끊겼을 때와 실패했을 때

- Derby 서버와 CockroachDB에서 Database Explorer는 연결 하나를 계속 쓴다. 서버가 꺼졌다 켜지면 다음에 표를 열 때 스스로 다시 연결하고, 하던 읽기를 한 번 더 한다. 전에는 손으로 다시 연결할 때까지 모든 표가 실패했다. 서버가 그 비밀번호를 이제 받지 않으면 표마다 다시 보내지 않는다.
- 콘솔이 열려 있을 때 연결이 실패해도 드라이버가 한 말이 그대로 나온다. 전에는 설정을 살펴보라는 말만 나왔다. 드라이버가 비밀번호를 되풀이하면 그 자리는 `***`가 된다.
- Database Explorer에서 PostgreSQL, H2, HSQLDB, Derby, CockroachDB의 표를 열다가 실패하면 그 줄에 드라이버의 말이 나온다.
- 연결이 끝나면 `Opened …` 알림을 닫지 않아도 다음 일이 이어진다. 전에는 연결하지 않은 소스의 콘솔에서 Run을 누르면 알림을 닫을 때까지 문장이 돌지 않았다. 실패를 알리는 창도 마찬가지다.
- PostgreSQL 소스를 연결하는 동안 다른 소스를 시험하거나 저장하거나 지우면, 거절하지 않고 앞의 일이 끝나기를 기다린다. 이름이 겹치는 것처럼 정말 거절할 때는 그 까닭을 그대로 말한다.
- 연결하는 동안 `Deactivate`(Ctrl+F2)를 누르면 그 연결이 멈춘다. PostgreSQL, H2, HSQLDB, Derby, CockroachDB, Firebird, SQL Server, Oracle, ClickHouse와 자기 드라이버로 만든 소스가 그렇고, Services 창의 `Deactivate`도 같다. 드라이버의 프로세스도 끝나고, 조금 뒤에 연결되는 일이 없으며, 오류 알림도 없다. 읽고 있던 표와 열도 함께 멈춘다. 전에는 연결하는 중인 소스에서 이 메뉴가 아무 일도 하지 않았다.
- `Deactivate`는 그 줄의 소스만 멈춘다. 같은 엔진의 다른 소스가 연결하는 중이면 그 연결은 이어진다. 명령 팔레트의 `Disconnect H2 Data Source`처럼 엔진을 가리키는 명령은 그 엔진에서 연결하는 중인 것을 모두 멈춘다.
- 연결하는 중인 소스를 저장하거나 지우면 그 연결이 멈춘다. PostgreSQL과 자기 드라이버로 만든 소스도 같다. 전의 설정으로 연결되는 일이 없고, CockroachDB의 저장이 대답하지 않는 서버를 기다리지도 않는다. 콘솔이 쓰는 프로세스는 그대로 남는다.
- 한 엔진은 연결을 하나만 가진다. 소스 둘을 이어서 열면 어느 서버가 더 빨리 대답하든 나중에 연 것이 남는다. 앞의 것이 늦게 끝나면 다시 연결하라고 말한다. CockroachDB는 앞의 연결을 바로 멈추고 아무 말도 하지 않는다. 같은 소스를 빠르게 두 번 열어도 오류가 나오지 않는다. 위의 여덟 엔진이 모두 그렇다. 전에는 늦게 대답한 앞의 소스가 나중 것의 자리를 가져갔다.
- Derby의 소스를 빠르게 두 번 열어도 연결은 하나만 남는다. 전에는 하나가 남아 연결을 끊거나 창을 닫아도 끝나지 않았다. 끊긴 Derby 연결을 다시 만드는 동안 연결을 끊어도 그 일을 기다리지 않는다.
- PostgreSQL에 없는 스키마를 적으면, 스키마가 있는지, 이름이 서버에 있는 그대로인지, 사용자가 써도 되는지 보라고 말한다.
- `Test Connection`은 비밀번호가 없는 것과 드라이버를 승인하지 않은 것을 그렇게 말한다.
- 자기 드라이버로 만든 소스의 URL에 비밀번호를 적으면, 이름과 비밀번호는 URL에 둘 수 없다고 말한다.
- PostgreSQL에 연결한 뒤 비밀번호를 보관하지 못하면 연결을 닫고 까닭을 말한다.
- PostgreSQL 서버가 `pg_hba.conf`의 규칙이나 LOGIN 권한 때문에 거절하면 비밀번호를 다시 묻지 않고 서버의 말을 보여 준다. `pg_hba.conf`의 규칙은 서버가 한국어로 말해도 알아본다.
- 열려 있는 CockroachDB 소스는 승인한 CA 파일과만 비교한다. 다른 CA 파일을 고른 초안을 시험해도 그 연결에는 아무 일이 없다.

다른 버전이 저장한 소스

- 기록에 이 버전이 읽지 못하는 소스가 있어도 나머지 소스는 그대로 열린다. 읽지 못한 소스의 이름을 알리고, 그 알림에서 기록을 열어 볼 수 있다. 읽지 못한 것은 기록에 그대로 두며, 다른 소스를 저장하거나 지워도 없어지지 않는다. 전에는 하나만 읽지 못해도 프로젝트의 모든 소스가 열리지 않았고, 어떤 엔진에서는 다음 저장 때 말없이 지워졌다.

## 정한 것

- 고르지 않은 원격 서버를 거절하는 것, `Connect Without SSL` 버튼, 모든 안내 문장은 이 프로그램이 정했다.
- 서버가 비밀번호를 거절하면 다시 묻는 창도 정한 것이다. 원본은 저장한 비밀번호가 없거나 틀릴 때 알림만 보여 주었다.
- 드라이버의 승인을 소스, 드라이버, 서버, 보호 방식마다 한 번만 묻는 것과, 초안의 승인을 5분 동안 기억하는 것은 정한 것이다.
- 끊긴 Derby와 CockroachDB 연결을 스스로 다시 만드는 것도 정한 것이다. Database Explorer는 읽기만 하므로 한 번 더 읽어도 바뀌는 것이 없다. 콘솔의 문장은 다시 보내지 않는다.
- 스스로 멈춘 연결에는 아무 알림도 보여 주지 않는다. 드라이버가 스스로 끝나지 않으면 0.7초 뒤에 그 프로세스를 끝낸다. 소스를 저장할 때 그 소스의 연결을 멈추는 것도 정한 것이다.
- 잘못된 Firebird와 ClickHouse의 이름을 말하는 문장, 그리고 거절하는 글자는 정한 것이다. 이 글자들은 URL에서 이름의 끝이나 옵션으로 읽힌다.
- `requireAuth`처럼 새 드라이버에만 있는 옵션도 받는다. 오래된 드라이버는 모르는 옵션을 말없이 지나칠 수 있다.
- SQL Server의 `Trust server certificate`를 SSH/SSL에 둔 것도 정한 것이다.
- HSQLDB와 Derby의 원격 드라이버 화면은 보지 못해서, 다른 서버 엔진의 순서를 따랐다.
- H2 서버가 다른 컴퓨터에 있으면 `ACCESS_MODE_DATA=r` 없이 연다. 이 설정은 처음 연결한 사람이 모두의 것을 정하기 때문이다. 쓰는 문장은 실행기가 막는다.
- `sslmode=allow`와 `prefer`는 URL에서만 고를 수 있다. 서버가 원할 때만 암호화하므로 창에서는 권하지 않는다.
- CockroachDB에는 URL only가 없어서, URL로 새 소스를 만들 때 창에 칸이 없는 옵션이 있으면 이름을 대며 거절한다.
- URL의 TLS 옵션을 담을 수 없을 때 거절하는 것과 그 문장은 정한 것이다.
- 적기만 한 비밀번호로 `Apply`가 켜지는 것, 저장이나 삭제가 연결을 멈추는 것도 정한 것이다.
- 읽지 못한 소스를 알리는 문장과, 프로젝트를 열 때마다 알리는 것은 정한 것이다.
- 템플릿은 TLS 선택과 `Trust server certificate`를 담지 않는다. 다른 서버에 쓰면 확인하지 않는 연결이 말없이 생기기 때문이다. URL only 템플릿은 URL에 적힌 `sslmode`를 그대로 가지며, 창이 그것을 보여 준다.

## 확인한 것

이 컴퓨터에 띄운 실제 서버와 실제 드라이버로 보았다. PostgreSQL 18.7(드라이버 42.7.15), H2 2.6.260, HSQLDB 2.7.4, Derby 10.17.1, Firebird 5.0.4(드라이버 Jaybird 6.0.7)다. 창의 세션, 어댑터, JDBC 실행기, 콘솔은 진짜 모듈이고, 편집기만 대역이었다. 앱의 화면에서 해 본 것은 아니다.

- PostgreSQL의 TLS: SSL이 없는 서버, 스스로 서명한 인증서, 자기 CA의 인증서, 이름이 다른 인증서, SSL만 받는 서버에서 모든 방식을 시험했다. `Require`는 확인 없이 암호화한다. `Verify CA`는 맞는 CA 파일이 있을 때만 연결한다. `Full Verification`은 `localhost`의 인증서를 `127.0.0.1`에서 거절한다. CA 파일이 없거나, 인증서가 아니거나, 다른 CA의 것이면 까닭이 나온다. CA 파일을 비우면 자바 런타임의 인증서로 확인한다. CA를 넣은 런타임의 사본에서는 연결했고, 넣지 않은 런타임에서는 거절했다.
- SSL만 받는 서버에 SSL 없이 연결하면 서버의 말을 보여 주고, 비밀번호는 다시 묻지 않는다.
- URL로 만든 소스, `My-Shop 2`나 `Ünï.Büro` 같은 이름, 옵션이 콘솔까지 가는 것. H2에서는 한글 이름의 데이터베이스도 시험하고, 연결하고, 콘솔에서 읽고 썼다.
- `Save`의 네 선택을 PostgreSQL, H2, HSQLDB, Derby에서 모두 보았다. 틀린 비밀번호, 맞는 비밀번호, 이름 바꾸기, 복제, 다른 데이터베이스, 다시 시작하기를 보았다. 서버에서 비밀번호를 바꾼 뒤의 흐름은 네 엔진 모두에서 보았다.
- 서버를 껐다 켠 뒤 표와 콘솔이 돌아오는 것을 네 엔진에서 보았다. 대답하지 않는 서버와 바로 끊는 서버의 말.
- 한 엔진의 소스 둘, 다른 프로그램이 열어 둔 H2 데이터베이스, H2 서버의 메모리 데이터베이스, 읽기 전용 Derby 네트워크 소스가 고치는 문장을 거절하는 것.
- 0.496.0의 코드로 저장한 소스 일곱 개(PostgreSQL 셋, H2의 서버와 파일과 URL only, HSQLDB의 서버)가 같은 칸과 같은 뜻으로 열리고, 저장한 PostgreSQL 비밀번호도 읽히는 것.
- 연결하는 동안 창을 닫거나, 소스를 지우거나, 이름을 바꾸거나, 폴더의 신뢰를 거두어도 자바 프로세스가 남지 않는 것.
- Firebird 5.0.4에서 다음을 보았다.
  - 별칭(`shop`, `SHOP`, `My Shop`, `상점`, `한글 상점`)과 경로(`/`와 `\`, 빈칸, 한글, `.gdb`)로 시험하고, 연결하고, 콘솔에서 읽었다. 별칭은 대소문자를 가리지 않는다.
  - 서버의 `WireCrypt`가 `Required`, `Enabled`, `Disabled`일 때 모두 연결한다. 앞의 둘은 암호화하고, 마지막은 하지 않는다. 비밀번호는 어느 때도 그대로 지나가지 않는다.
  - `Save`의 네 선택, 틀린 비밀번호와 바뀐 비밀번호, 이름 바꾸기, 복제, 다른 데이터베이스, 다른 주소, 다시 시작하기. 소스 둘과 프로그램 둘.
  - 표와 콘솔에서 읽고 쓰는 것, 한글과 여러 형식의 값, 트랜잭션, 잠긴 줄을 기다리는 것, 돌고 있는 문장을 멈추는 것, 격자가 만드는 문장, 읽기 전용 콘솔이 고치는 문장을 거절하는 것.
  - 서버를 껐다 켠 뒤 표와 콘솔이 돌아오는 것. 서버가 없는 주소, 닫힌 포트, 다른 엔진의 포트, 대답하지 않는 포트, 없는 데이터베이스, 허락하지 않은 데이터베이스의 말. 창은 드라이버의 말을 그대로 보여 준다.
- 대답하지 않는 서버에 연결하다가 멈추는 것을 H2, HSQLDB, Derby, CockroachDB, Firebird의 진짜 드라이버로 보았다. 진짜 Firebird 서버에는 연결하는 동안의 여러 순간에 멈추어 보았다. 1초 안에 끝나고 자바 프로세스가 남지 않았다. H2, HSQLDB, Derby의 파일을 여는 동안에도 같은 것을 보았다. Derby의 파일은 1.4초까지 걸렸다. 열려 있던 콘솔은 그 뒤에도 돌았다.
- 저장소에 있는 실제 연결 시험 가운데 H2, HSQLDB, Derby, Firebird와 H2의 JDBC 실행기 시험을 한 번씩 돌렸고 모두 지나갔다. H2의 시험은 고쳤다. 드라이버의 판이 2.2라고 여겼고, 콘솔이 쓸 수 있게 되기 전에 만든 것이었다.
- 오류 문장, 저장된 상태, 드라이버 로그 화면에 비밀번호가 없는 것.
- CockroachDB 소스를 PostgreSQL 서버에 연결하면 CockroachDB가 아니라고 거절한다.

서버 없이 도는 시험은 다음과 같다.

- `test/kept-session.test.js`: 끊긴 연결을 다시 만드는 것, 두 번 열어도 연결이 하나인 것, 콘솔 프로세스의 오류 문장.
- `test/connection-attempts.test.js`: 여덟 엔진에서 연결과 읽기를 멈추는 것, 멈춘 뒤 다시 연결하는 것, 연결하는 중에 저장하고 지우고 창을 닫는 것, 다른 소스의 연결은 그대로인 것, 나중에 연 소스가 남는 것, 연결하는 중인 줄에서 `Deactivate`를 누르는 것.
- `test/jdbc-shared-process.test.js`: 다시 연결하는 중인 Derby의 파일을 닫는 것.
- `test/firebird-provider.test.js`, `test/clickhouse-provider.test.js`, `test/clickhouse-projections.test.js`: 데이터베이스와 표의 이름.
- `test/postgresql-source-save.test.js`: 승인을 한 번만 묻는 것, 연결하는 동안 저장하고 지우는 것, 알림을 기다리지 않는 것, 표를 열지 못한 까닭, `Test Connection`의 문장, 비밀번호를 보관하지 못했을 때.
- `test/postgresql-jdbc.test.js`: 이름, URL의 옵션, TLS 방식이 드라이버의 속성이 되는 것.
- `test/postgresql-names.test.js`: 추정, 측정, 비교, 셀 편집의 이름과 창의 문장. 서버가 있으면 `test/postgresql-names-host.js`가 그 이름의 표를 만들어 끝까지 해 본다.
- `test/engine-object-names.test.js`, `test/full-text-search.test.js`: 여섯 엔진의 표를 여는 문장과 검사, 엔진마다 다른 따옴표.
- `test/data-source-dialog-remote.test.js`: 창의 세션. 고르기 전에는 저장하지 않는 것, 문장, URL과 칸이 맞는 것.
- `test/data-source-fields-workbench.test.js`: 창의 SSH/SSL 탭과 `Save` 칸.
- `test/source-passwords.test.js`: 보관 기간, 거절된 뒤, 다른 서버, 되돌리기.
- `test/source-password-places.test.js`: 비밀번호가 적은 곳으로만 가는 것. 복제, 연결하는 중의 저장과 삭제, 밖에서 바뀐 기록, 창 둘과 다른 워크스페이스, 여덟 JDBC 엔진.
- `test/data-source-record-later-version.test.js`: 읽지 못하는 소스가 다른 소스를 막지 않고 기록에 남는 것.
- `test/cockroach-ca-file.test.js`: 초안의 CA 파일이 열린 소스를 건드리지 않는 것.
- `test/jdbc-url-credentials.test.js`: URL에 든 비밀번호를 알아보는 것.
- `test/source-passwords-commands.test.js`: Database Explorer에서 연결할 때 묻는 것과 승인 창.
- `test/data-source-dialog-url.test.js`, `test/data-source-url.test.js`: 칸과 URL이 서로 맞는 것, URL과 파일에서 만든 소스.
- 여덟 엔진의 어댑터를 창의 세션에 붙여, 한글 이름, 취소, 연결 끊기, 두 창에서 함께 고친 소스, 믿지 않는 폴더를 시험해 보았다.
- 바뀐 워크벤치 파일은 고정한 Code OSS 소스에 붙인 사본에서 TypeScript로 검사했고, 알림이 없었다.
- Derby의 네트워크 클라이언트처럼 읽기 전용 요청을 흘려 버리는 드라이버를 만들어, 실행기가 질의를 받는 것을 보았다.

## 남은 것

- CockroachDB, SQL Server, Oracle, ClickHouse의 실제 서버에는 연결해 보지 않았다. 이 컴퓨터에 없다. 다른 컴퓨터에 있는 서버도 시험하지 않았다.
- ClickHouse는 드라이버도 이 컴퓨터에 없다. 빈칸이나 한글이 있는 데이터베이스 이름과 `_`가 있는 서버 이름을 드라이버가 어떻게 읽는지 보아야 한다. 데이터베이스가 다르게 읽히면 연결한 뒤의 확인에서 거절된다.
- Firebird와 ClickHouse의 Host는 IPv6 주소(`::1`)를 받지 않는다.
- Firebird 서버는 잠금 파일의 경로에 한글이 있으면 시작하지 못하고, `databases.conf`의 한글 별칭은 Windows의 문자 집합(CP949)으로 적어야 읽는다. 서버의 일이라 여기서 고칠 것은 없다.
- 한국어 Windows의 Firebird 서버가 파일을 열지 못하면 Windows의 문장이 깨져 나온다. 드라이버가 이미 깨진 글자를 준다.
- Firebird의 URL에 `wireCrypt`처럼 담을 자리가 없는 옵션이 있으면, 그 옵션의 이름을 말하고 받지 않는다.
- `For session`인 Derby와 CockroachDB는 다시 연결하는 데 실패하면 비밀번호를 다시 묻는다.
- H2나 Derby의 파일 경로에 `@`가 있으면 드라이버의 말 대신 짧은 말이 나온다. 비밀번호가 섞였는지 알 수 없기 때문이다.
- H2 서버는 없는 `mem:` 데이터베이스를 물으면 아무 말 없이 연결을 끊는다. 그래서 연결이 끊겼다는 말만 나온다.
- SSH 터널, 클라이언트 인증서와 키, `Use truststore`의 선택, `Copy from…`, `IDE Passwords Settings…`는 이 엔진들에 아직 없다.
- H2의 `ssl://`, HSQLDB의 `hsqls://`, Derby의 SSL은 받지 않는다. ClickHouse와 Firebird에도 TLS 선택이 없다.
- 이름은 PostgreSQL 18.7(UTF-8, EUC_KR, WIN1252)과 H2 2.6, HSQLDB 2.7, Derby 10.17의 실제 데이터베이스에서 시험했다. `Full-text Search`의 문장도 이 네 엔진에서 돌렸다. CockroachDB, SQL Server, Oracle, ClickHouse는 서버가 없어 문장이 바르게 만들어지는 것만 시험했다.
- PostgreSQL의 데이터베이스 이름은 따옴표, `/`, `\`, `,`, `;`와 앞뒤의 빈칸을 아직 받지 않는다. `pg_`로 시작하는 스키마는 추정과 셀 편집을 하지 않는다. `$user`라는 스키마는 서버가 사용자 이름으로 읽어서 고를 수 없다.
- 추정하는 문장의 열은 32개까지다. 셀 편집의 표는 키 하나와 다른 열 127개까지다.
- 이름에 CR이 있는 표는 추정할 문장에 적을 수 없다. 편집기가 CR을 줄 끝으로 읽기 때문이다. Database Explorer와 셀 편집에서는 열린다. JDBC 편집기의 실행은 줄 끝을 파일에 있는 그대로 보내므로, CRLF 파일에 적은 줄바꿈 이름은 찾지 못한다.
- ClickHouse의 projection은 이름이 128자를 넘는 표에서 찾지 않는다. 이름에 탭이나 줄바꿈이 있는 Firebird와 ClickHouse의 표는 실제 서버에서 열어 보지 않았다.
- Oracle의 SID와 서비스 이름은 글자, 숫자와 몇 가지 기호만 받는다.
- SQL Server의 Port는 원본에서 비어 있지만 여기서는 1433이 적혀 있고, Windows 인증은 없다. PostgreSQL의 `pgpass`와 CockroachDB의 URL only도 없다.
- HSQLDB, Derby, CockroachDB의 User는 원본에서 비어 있지만 여기서는 흔한 이름이 적혀 있다.
- 템플릿에서 만든 소스는 `Save`가 `Never`다. 아직 저장하지 않은 소스를 복제하면 고른 것이 따라간다.
- 새 JDBC 엔진은 Apply할 때 연결을 시험하지 않는다. PostgreSQL은 비밀번호를 새로 적었을 때만 시험한다. 저장한 비밀번호가 틀린 것은 처음 연결할 때 알게 된다.
- PostgreSQL 서버가 영어가 아닌 말로 LOGIN 권한이나 사용자가 없다고 하면 아직 비밀번호가 틀린 것으로 여기고 다시 묻는다. 문장만으로는 구별할 수 없다.
- PostgreSQL, MySQL, MariaDB의 비밀번호 옆에는 적은 곳의 표시가 없다. 이 저장 방식은 전의 버전과 함께 쓴다. 창에서 주소를 바꾸면 다시 묻지만, 기록 파일의 주소를 손으로 바꾸면 알지 못한다.
- 0.496.0과 그 전의 버전은 이 버전이 저장한 HSQLDB, Derby, CockroachDB, Firebird, ClickHouse 소스 가운데 읽지 못하는 것이 있으면 프로젝트의 소스를 열지 못한다. H2와 PostgreSQL의 읽지 못하는 소스는 그 엔진의 다른 소스를 저장할 때 기록에서 지운다. 그 버전에도 같은 고침이 있어야 한다.
- 원본에서 볼 것: 저장한 소스에 비밀번호만 새로 적었을 때 `Apply`가 켜지는지, Derby 서버를 껐다 켠 뒤 다른 표를 열 때, 없는 스키마를 URL에 적었을 때의 말, CA 파일을 비우고 `Full Verification`을 골랐을 때, SQL Server에서 인증서를 믿는 자리, 서버에서 비밀번호가 바뀐 뒤의 흐름, HSQLDB와 Derby의 원격 드라이버 화면.
