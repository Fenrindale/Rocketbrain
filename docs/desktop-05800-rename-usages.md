# 0.580.0 PostgreSQL·MySQL·MariaDB의 이름 바꾸기와 쓰인 곳

DataGrip 2026.3은 표, 뷰, 열, 루틴의 이름을 바꿀 때 그 이름을 쓰는 뷰·루틴·트리거의 정의와 콘솔, SQL 파일을 함께 찾아 보여 주고 고친다. Rocketbrain은 SQLite에서만 그렇게 했고, 서버에서는 이름만 바꾸거나(PostgreSQL) 프로젝트의 SQL 파일만 따라 바꿨다(MySQL·MariaDB).

## 창

`Rename…`(Shift+F6)의 `Search in loaded sources`, `Search in comments and strings`, `Search for text occurrences`, `Scope`, `Preview`가 PostgreSQL, MySQL, MariaDB에서도 켜진다. 세 상자는 원본처럼 엔진과 종류를 가리지 않고 마지막 상태를 기억한다.

바꾸는 대상은 Database Explorer와 콘솔에서 이름을 바꿀 수 있는 표, 뷰, 열과 MySQL·MariaDB의 프로시저, 함수다. PostgreSQL의 루틴은 아직 정의 탭에서 이름을 바꾼다.

## 찾는 곳

| 곳 | 찾는 때 | 바뀌는 것 |
| --- | --- | --- |
| 뷰, 루틴, 트리거의 정의 | `Search in loaded sources` | 아래의 `Refactor` |
| 콘솔, 데이터 소스가 붙은 SQL 파일 | 늘 | 코드 |
| 데이터 소스가 붙지 않은 프로젝트의 SQL 파일 | 늘 | 파일의 방언을 쓰는 데이터 소스가 이것 하나이거나 이것이 앞에 있을 때 코드 |
| 주석과 문자열 | `Search in comments and strings` | 없음. 목록에만 나온다 |
| 그 밖의 `.sql`, `.txt`, `.md` | `Search for text occurrences` | 없음. 목록에만 나온다 |

- 이름은 글자가 아니라 뜻으로 찾는다. 별칭, 다른 스키마나 다른 표의 같은 이름은 나오지 않는다. PostgreSQL 루틴의 `$$` 안과 MySQL 트리거의 `NEW`·`OLD` 뒤의 열도 찾는다.
- 새 이름이 그 글에서 이미 다른 것을 뜻하면 그 글은 바꾸지 않고 까닭을 적어 목록에 둔다.
- 새 이름은 따옴표가 필요할 때만 따옴표를 붙여 쓴다.
- 바뀔 것뿐이면 `Refactor`가 바로 바꾼다. 바뀌지 않는 자리나 읽지 못한 정의가 있으면 `Preview`를 누르지 않아도 먼저 보여 준다.
- MySQL·MariaDB에서는 `rocketbrain.sql.project.renameEmbeddedJava`를 켰을 때 Java 코드 속 SQL도 전처럼 함께 바뀐다. 이것은 미리 보기에 나오지 않는다.

## Refactoring Preview

목록 아래에 `Execute SQL Script`와 `Open in Console`이 있다. `Open in Console`은 이름을 바꾸는 문장만 새 콘솔에 쓰고 `Execute SQL Script`의 표시를 지운다. 표시가 없으면 `Refactor`는 서버에 아무것도 보내지 않고 글만 바꾼다. SQLite에는 이 줄이 없다.

## Refactor

서버에는 이름을 바꾸는 문장만 간다. 정의는 원본처럼 정의 탭의 보내지 않은 수정으로 남는다.

- PostgreSQL은 뷰와 트리거를 스스로 따라 바꾼다. 그 자리는 그렇게 적혀 목록에 나온다. 루틴의 본문은 그대로이므로 수정으로 남는다.
- MySQL과 MariaDB는 트리거가 걸린 표의 이름만 따라간다. 뷰, 루틴, 트리거의 본문은 수정으로 남고, 그때까지 그 뷰와 루틴은 실패한다.
- 이름을 바꾼 뒤 정의를 다시 읽어, 서버가 이미 바꾼 자리는 두고 남은 자리만 고친다. 그 사이에 정의가 달라졌으면 고치지 않고 알린다.
- 남은 수정이 있는 뷰, 루틴, 트리거는 Database Explorer와 탭에서 이름이 파랗다. 정의를 열어 `Submit`으로 보내거나 `Roll Back`으로 버린다.
- 이미 사람이 고치던 정의는 건드리지 않고 목록에 그렇게 적는다. 원본은 이때 `Refactor` 전체를 거절한다.

## 하지 않는 것

- 보내지 않은 수정은 창을 닫으면 사라진다. 원본은 다음에 열 때도 남긴다.
- 여러 정의를 한꺼번에 `Submit`하지 않는다.
- 콘솔이 붙은 스키마가 아닌 PostgreSQL 스키마의 표처럼 이름을 읽어 두지 않은 곳에서는 전처럼 이름만 바꾼다.
- 외래 키는 서버가 따라가므로 목록에 넣지 않는다. 이벤트는 찾지 않는다.
- 다른 엔진(H2, Oracle, SQL Server 등)은 이름만 바꾼다.
- 원본에서 열 이름 바꾸기의 미리 보기와 루틴 이름 바꾸기의 미리 보기는 보지 못했다. 표와 같은 규칙으로 했다.

## 확인

실제 PostgreSQL 서버에서 표, 열, 뷰의 이름을 바꾸고 남은 수정을 모두 보내 루틴이 다시 도는 것을 시험한다(`test/rename-usages.integration.test.js`). MySQL과 MariaDB는 `test/rename-usages-mysql.integration.test.js`다.

## 설치본 확인

이 버전은 0.582.0과 함께 묶어 공개한다. [Windows x64 빌드 53116202415](https://github.com/Fenrindale/Rocketbrain/actions/runs/53116202415)의 격리 설치본에서 일회용 PostgreSQL 18.7 40건, MySQL 8.4.13 44건, 모두 **84건**을 확인했다. 표·열·뷰·함수의 이름 바꾸기, 미리 보기와 `Open in Console`, 콘솔 글의 변경, 보내지 않은 정의의 파란 이름과 `Submit`, `Roll Back`을 검사했다.
