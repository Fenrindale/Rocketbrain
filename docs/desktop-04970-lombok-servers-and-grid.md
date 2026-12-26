# Desktop 0.497.0: Lombok, 다른 컴퓨터의 서버, 많은 행, 지우기와 닫기 전의 확인

한 버전에 든 일이 많아 부분마다 문서를 나누었다. 여기에는 줄거리만 적는다.

## Java

- **Lombok과 어노테이션 프로세서**: 프로젝트가 Lombok을 쓰면 손댈 것 없이 getter, builder, `log`를 안다. Gradle의 프로세서도 처음부터 돈다. 엔진에서 돌지 못하는 프로세서는 그 모듈에서만 끄고 다시 빌드하고, 끝나지 않는 프로세서는 멈추고 엔진을 다시 켤 수 있다. → [Lombok](desktop-04970-lombok.md), [프로세서](desktop-04970-processors.md)
- **Safe Delete**: Project 창에서 파일, 패키지, 폴더를 지울 때도 먼저 쓰이는 곳을 찾는다. → [Safe Delete](desktop-04970-safe-delete.md)
- **신뢰 질문과 매개변수 이름 힌트**: 신뢰를 물은 프로젝트에 두 번째 질문이 나오지 않는다. 엔진이 한 번 답하지 못해도 힌트가 다시 나온다. → [신뢰, 힌트, 메뉴, 트랜잭션, Statements](desktop-04970-trust-menus-execute.md)

## Database

- **다른 컴퓨터의 서버**: PostgreSQL, H2, HSQLDB, Derby, CockroachDB, SQL Server에 TLS를 고르고 연결한다. 비밀번호를 간직하고, 연결하는 중에도 Deactivate가 듣는다. 대문자, 빈칸, 한글이 든 이름의 스키마와 표를 연다. → [서버](desktop-04970-remote-servers.md)
- **결과 표**: 셀에 바로 치면 한글도 첫 글자부터 들어간다. 쪽 크기를 마음대로 정하고, 한 번에 200,000행까지 읽는다. Reset View, 컬럼 끌기, 표의 키가 원본과 같다. → [셀과 키](desktop-04970-grid-typing.md), [많은 행](desktop-04970-grid-watched.md)
- **SQL 파일**: `*.pks`, `*.pkb`, `*.ddl` 같은 파일을 SQL로 연다. File Structure와 Structure 창이 패키지 안의 함수와 프로시저를 보인다. → [이름](desktop-04970-sql-file-names.md), [구조](desktop-04970-sql-structure.md)
- **문장이 여럿일 때의 Ctrl+Enter**: Statements 목록에서 고른다. 열린 트랜잭션이 있으면 Drop, Rename, Modify가 기다리지 않고 그렇다고 말한다. → [신뢰, 힌트, 메뉴, 트랜잭션, Statements](desktop-04970-trust-menus-execute.md)

## 두 모드 모두

- **끝내기 전의 질문**: 마지막 창을 닫을 때 Confirm Exit가 나오고, 도는 프로그램이 있으면 프로그램마다 묻는다. 창이 닫히면 명령 파일로 시작한 프로그램도 함께 끝난다. → [끝내기](desktop-04970-exit-question.md)
- **편집기 메뉴**: Copy as Plain Text, Compare with Clipboard, Open in Associated Application이 된다.

## 0.496.0 설치본에서 고친 것

(0.496.0 설치본을 눌러 본 뒤에 적는다.)

## 남은 것

부분마다 문서의 "남은 것"에 적었다. 큰 것은 다음과 같다.

- CockroachDB, SQL Server, Oracle, ClickHouse는 실제 서버에서 해 보지 않았다.
- SSH 터널과 클라이언트 인증서가 없다.
- `@Builder`, `@With`, `@Accessors`가 있는 필드의 이름을 바꾸면, 만들어진 이름을 쓰는 곳은 함께 바뀌지 않는다.

## 설치본 결과

설치본 확인 전.
