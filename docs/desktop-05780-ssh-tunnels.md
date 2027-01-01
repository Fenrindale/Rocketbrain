# 0.578.0 Data Sources and Drivers: SSH 터널과 SSL

DataGrip 2026.3처럼 데이터 소스마다 `SSH/SSL` 탭에서 SSH 터널과 SSL을 정한다. 서버에 TCP로 가는 모든 엔진이 같은 화면을 쓴다. SSH 접속 정보는 `Tools > SSH Configurations`에 한 번 만들어 여러 데이터 소스가 같이 쓴다.

## 새로 되는 것

- MySQL, MariaDB, PostgreSQL, CockroachDB, SQL Server, Oracle, H2, HSQLDB, Derby(서버), Firebird, ClickHouse, 그리고 URL에 호스트와 포트가 하나씩 있는 사용자 드라이버를 SSH 터널로 연다.
- Oracle, H2, HSQLDB, Derby, ClickHouse에도 SSL을 쓴다. SQL Server에 CA 파일을, PostgreSQL과 CockroachDB에 클라이언트 인증서를 쓴다. MySQL과 MariaDB의 SSL을 이 탭에서 정한다.
- 보호가 없는 연결을 데이터 소스와 주소마다 한 번만 묻고 답을 기억한다.
- 콘솔, Database Explorer, Test Connection, 데이터 편집기, 실행 계획, 문서, MySQL의 백업과 복원이 모두 같은 터널로 간다.

## SSH 터널

1. `Data Sources and Drivers > SSH/SSL`에서 `Use SSH tunnel`을 켠다.
2. `SSH configuration`에서 고른다. 없으면 `<create configuration>`이나 `…`로 `SSH Configurations` 창을 연다.
3. `Local port`는 비워 두면 그때그때 빈 포트를 쓴다.

데이터 소스의 Host와 Port에는 SSH 서버에서 본 데이터베이스의 주소를 적는다. `localhost`는 SSH 서버 자신이다.

- 터널은 첫 연결 앞에서 열리고, 한 데이터 소스의 연결이 모두 같이 쓴다. SSH 설정과 주소가 같으면 다른 데이터 소스와도 같이 쓴다. 마지막 연결이 끝나거나 데이터 소스를 끊거나 지우거나 창을 닫으면 끝난다.
- 터널이 끊기면 열린 콘솔에 알리고, 다음 연결이 터널을 다시 연다. 끝나지 않은 트랜잭션은 서버가 되돌린다.
- 오른쪽 복사 단추는 다른 데이터 소스의 SSH 설정을 가져온다.

## SSH Configurations

`Settings > Tools > SSH Configurations`(Database 모드)와 `…` 창은 같은 목록이다. 더하기(`Insert`), 지우기(`Delete`), 복제, 이름 바꾸기(`F2`)가 있다.

| 칸 | 뜻 |
| --- | --- |
| Host, Port, Username | SSH 서버와 사용자 |
| Authentication type | `Password`, `Key pair`, `OpenSSH config and authentication agent` |
| Private key file, Passphrase | 키 파일의 자리와 그 암호. 파일은 복사하지 않는다 |
| Save password, Save passphrase | 끄면 창마다 한 번 묻는다 |
| Visible only for this project | 이 프로젝트에서만 보인다 |
| Test Connection | 로그인해 보고 바로 끊는다. 아무것도 저장하지 않는다 |

- **처음 보는 서버는 키의 지문을 보이고 묻는다.** `Yes`를 누르기 전에는 로그인하지 않는다. 그 뒤 다른 키를 보이는 서버는 거부한다. 서버의 키를 정말 바꿨다면 `Forget Host Key`를 누르고 다시 연결한다.
- 원격 작업 공간(`rocketbrain.sshWorkspace.profiles`)의 접속도 목록에 있고 여기서 고칠 수 있다. 이 화면에 없는 값은 그대로 남는다. 지우는 것은 설정에서만 한다.
- 암호는 시스템의 비밀 저장소에만 있다. 설정 파일, 기록, 오류 문장, 명령줄에는 없다. 서버나 사용자 이름을 바꾸면 저장한 암호를 쓰지 않는다.

## SSL

`Use SSL`을 켜면 가장 많이 확인하는 방식으로 시작한다. `Copy from…`은 다른 데이터 소스의 SSL 설정을 가져온다.

| 엔진 | Mode | 클라이언트 인증서 |
| --- | --- | --- |
| PostgreSQL, CockroachDB, MySQL, MariaDB | Require, Verify CA, Full Verification | 된다 |
| SQL Server | Require, Full Verification | 안 된다 |
| Oracle | Verify CA, Full Verification | 안 된다 |
| ClickHouse | Require, Full Verification | 안 된다 |
| Derby | Require, Verify CA | 안 된다 |
| H2 | Verify CA | 안 된다 |
| HSQLDB | Full Verification | 안 된다 |

- `Require`는 암호화만 하고 상대를 확인하지 않는다. `Verify CA`는 인증서를, `Full Verification`은 인증서와 서버의 이름을 확인한다. H2와 Derby의 드라이버는 이름을 확인하지 못한다.
- **터널을 지나도 `Full Verification`은 `127.0.0.1`이 아니라 Host에 적은 진짜 이름을 확인한다.** Host가 IP 주소면 SQL Server는 그대로 되고, MySQL과 MariaDB는 인증서에 있는 이름을 `Certificate DNS name`에 적는다. 이 칸은 필요할 때만 보인다. 다른 엔진은 확인을 줄이는 대신 연결하지 않고 이유를 알린다.
- CA 파일이 없으면 Java의 인증서를 쓴다. MySQL과 MariaDB는 이 프로그램의 인증서를 쓴다.
- PostgreSQL 드라이버는 다른 계정도 읽을 수 있는 키 파일을 거부한다. 파일의 권한을 자기 계정만으로 줄인다.
- PostgreSQL에서 클라이언트 인증서와 `Verify CA`나 `Full Verification`을 같이 쓰려면 CA 파일도 골라야 한다.
- Firebird는 자기 방식으로 암호화하므로 SSL 칸이 없다. 사용자 드라이버는 JDBC URL에 적는다.

## 보호가 없는 연결

탭 아래의 문장이 지금 설정으로 무엇이 보호되는지 말한다. 다른 컴퓨터로 가는 연결이 암호화되지 않거나 상대를 확인하지 않으면 연결하기 전에 묻는다. `Connect Anyway`를 누르면 그 데이터 소스와 그 주소에는 다시 묻지 않는다. 보호가 더 줄거나 주소가 바뀌면 다시 묻는다. 터널로 가면 묻지 않는다.

다른 컴퓨터의 PostgreSQL과 CockroachDB는 SSL을 쓸지 먼저 골라야 한다. SSL 없이 쓰려면 `Connect Without SSL`을 누른다.

## 전과 달라진 것

- **보호 없이 다른 컴퓨터에 연결하던 데이터 소스는 새 판에서 처음 연결할 때 한 번 묻는다.** MySQL, MariaDB, PostgreSQL, SQL Server, Oracle은 전에 연결할 때 묻지 않았다. CockroachDB, H2, HSQLDB, Derby, ClickHouse, Firebird는 5분이 지나면 다시 물었는데 이제 답을 기억한다.
- `Use SSL`을 켜면 전에는 `Require`로 시작했다. 이미 만든 데이터 소스의 방식은 그대로다.
- MySQL과 MariaDB의 `TLS` 칸은 `Use SSL`과 `Mode`가 되었다. 전의 `Verify server`는 `Full Verification`으로 보이고, 적어 둔 인증서 이름도 그대로다.
- 전부터 MySQL 데이터 소스에 있던 SSH 터널은 `user@host:port (older settings)`로 보이고 그대로 쓰인다. 다른 것을 고르거나 끄면 없어진다. 이 탭이 보이지 못하는 SSL 설정(Java 저장소, PKCS#12, 클라우드 로그인)도 그대로 쓰인다. `Use SSL`을 끄면 버리고 새로 고른다.
- SQL Server의 `Trust server certificate` 칸은 없어졌다. Mode의 `Require`가 같은 뜻이고, 전에 켜 둔 것은 `Require`로 보인다.
- H2를 터널로 열면 연결에 읽기 전용 표시를 하지 않는다. 그 표시는 서버에 있는 다른 사람의 연결까지 읽기 전용으로 만든다.
- SSH나 SSL 설정을 바꾸어 적용하면 열린 연결을 닫는다. 다음에 쓸 때 다시 연결한다.

## 원본과 다른 것

- SSL을 켜면 원본은 `Require`로, 여기서는 가장 많이 확인하는 방식으로 시작한다.
- `Use truststore`의 IDE, Java, System은 보이기만 한다. 고를 수 없다.
- 클라이언트 키의 암호는 `Forever`로만 저장한다.
- SSH 설정의 창은 원본보다 목록이 넓다. 받아들인 서버 키와 `Forget Host Key`는 원본의 이 화면에서 본 것이 아니다.
- `OpenSSH config and authentication agent`는 이 컴퓨터의 `ssh` 프로그램으로 로그인한다. `~/.ssh/config`의 별명을 Host 목록으로 보이지는 않는다.

## 되지 않는 것

- 암호를 두 번 묻는 SSH 로그인(keyboard-interactive, 2단계 인증), SSH 설정의 프록시와 keep-alive, 여러 SSH 서버를 거치는 터널
- 이름으로 찾는 SQL Server 인스턴스의 터널. 터널은 포트 하나로 간다. 인스턴스 대신 포트를 적는다.
- 서버가 다른 주소로 돌려보내는 연결(Oracle의 일부 구성, Azure SQL의 redirect). 새 주소는 터널로 가지 않는다.
- H2, HSQLDB, Derby, Oracle, SQL Server, ClickHouse의 클라이언트 인증서
- 데이터 소스 템플릿에는 SSH와 SSL 설정이 들어가지 않는다.
- 사용자 드라이버가 암호화 없이 연결하는지는 알 수 없어 묻지 않는다.
- MySQL의 `mysqldump` 백업과 복원은 터널로 되지만 SSL과 함께는 되지 않는다.

## 확인한 것과 확인하지 못한 것

이 컴퓨터의 진짜 SSH 서버 뒤에 진짜 PostgreSQL 18, MySQL 8.4, H2, HSQLDB, Derby를 두고 확인했다. 맞는 인증서, 다른 기관의 인증서, 다른 이름, 끊긴 터널, 바뀐 서버 키를 넣었다. PostgreSQL과 MySQL은 클라이언트 인증서도 확인했다.

다음은 확인하지 못했다.

- **SQL Server, Oracle, ClickHouse, Firebird, CockroachDB, MariaDB의 터널과 SSL을 진짜 서버로.** 드라이버에 넘기는 URL만 확인했다.
- `OpenSSH config and authentication agent`를 진짜 에이전트로. 시험은 사용자의 키를 쓰지 않는다.
- 원본의 SSH 설정 칸, 복사 단추가 하는 일, 서버 키 질문의 모양

## 설치본 확인

이 버전은 0.582.0과 함께 묶어 공개한다. [Windows x64 빌드 53116202415](https://github.com/Fenrindale/Rocketbrain/actions/runs/53116202415)의 격리 설치본, 시험 안에서 띄운 SSH 서버, 그 뒤의 일회용 PostgreSQL 18.7에서 **17건**을 확인했다. 새 서버의 키를 묻는 창이 Settings와 데이터 소스 창 앞에 나오는 것, 틀린 암호, 터널을 지나는 콘솔, 터널이 끊긴 뒤의 다시 연결, SSH 암호가 설정과 결과에 남지 않는 것을 검사했다.
