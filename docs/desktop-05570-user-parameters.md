# 0.557.0 SQL의 사용자 매개변수

DataGrip 2026.3의 **Settings ▸ Database ▸ Query Execution ▸ User Parameters**에서 무엇을 매개변수로 볼지 정한다. 지금까지 이 화면은 보기만 할 수 있었고 `?`와 `:name`만 값을 물었다. 화면과 동작은 DataGrip 2026.3(MySQL)에서 확인했다.

## 설정 화면

- **Enable in query consoles and SQL files**: 콘솔과 SQL 파일을 실행할 때 아래 패턴의 값을 묻는다.
- **Enable in string literals with SQL injection**: Java 문자열 안의 SQL에서 아래 패턴을 매개변수 색으로 보인다.
- **Substitute inside SQL strings**: 작은따옴표 안에서도 패턴을 찾는다. 처음에는 꺼져 있다.
- **Parameter patterns**에는 여덟 패턴이 있다. 두 상자와 순서는 바꿀 수 있지만 식과 언어는 고칠 수 없고 지울 수 없다.

| 보이는 글 | 언어 |
|---|---|
| `"#name#"` | XML |
| `"$a.b.c$?"`, `"#a.b.c#?"` | SQL을 뺀 모두 |
| `"%(name)s"` | Python |
| `"%name"` | Java, PHP, Python |
| `":'name'"` | PostgreSQL |
| `"${name}"`, `"$(name)"` | 모든 언어 |

- 줄을 고르면 그 자리에서 **Pattern**, **In scripts**, **In literals**와 언어 링크가 열린다. 닫힌 줄에는 `everywhere`, `in scripts`, `in literals`, `disabled` 중 하나와 언어가 나온다.
- **Add**(Alt+Insert)는 빈 패턴을 맨 끝에 넣는다. 처음에는 In literals만 켜져 있으므로 콘솔에서 쓰려면 In scripts를 켠다. **Remove**(Alt+Delete), **Up**(Alt+Up), **Down**(Alt+Down)도 있다.
- 언어 링크는 상자가 있는 나무를 연다. SQL 아래에 방언이 있고, SQL을 켜면 모든 방언이다.

## 패턴

- 패턴은 정규식이다. 첫 괄호 그룹의 글이 매개변수의 이름이고, 이름이 같으면 한 번만 묻는다. 그룹이 없으면 나올 때마다 따로 묻는다.
- 두 패턴이 같은 자리에서 시작하면 위에 있는 것을 쓴다.
- 백틱과 큰따옴표로 묶은 이름, 주석 안에서는 찾지 않는다. `?`와 `:name`은 작은따옴표 안에서 찾지 않는다.

## Parameters 창

- 준 글은 그대로 들어간다. `${id}`에 `5`를 주면 `5`가, `'${id}'`는 (작은따옴표 안을 켰을 때) `'5'`가 된다.
- **여러 문장을 한 번에 실행하면 창이 한 번만 열리고** 모든 문장의 매개변수가 함께 나온다. 이름은 문장이 달라도 하나이고 `?`는 자리마다 따로다. 창을 닫으면 어느 문장도 실행하지 않는다. 0.556.0까지는 문장마다 창이 열려, 앞 문장이 이미 실행된 뒤에 다음 값을 물었다. 문장 사이에 빈 줄이 있거나 줄 끝이 CRLF여도 같다.
- `?`의 이름은 `#1`, `#2`이다.
- 매개변수 옆에는 그것이 들어 있는 식이 나온다. `_ as total`, `(_, ${name})`처럼 별칭과 값 목록도 보이고, 작은따옴표 안의 것은 그 글이 나온다.

## 원본과 다르거나 확인하지 못한 것

- 설정은 사용자 설정 `rocketbrain.database.userParameters`에 저장한다. 원본의 설정 파일은 읽거나 쓰지 않는다.
- 원본의 PostgreSQL 패턴은 그 줄의 마지막 따옴표까지를 매개변수 하나로 보고 이름이 없다. Rocketbrain은 `:'name'` 하나만 보고 `name`을 이름으로 쓴다.
- 이름이 빈 `${}`는 원본에서 이름이 `}`로 나온다. Rocketbrain은 이름 없는 매개변수로 묻는다.
- 원본은 `?`의 번호를 다른 매개변수와 섞어 세는 때가 있다. Rocketbrain은 `?`와 이름 없는 것만 차례로 센다.
- 정규식은 JavaScript의 식이다. Java에만 있는 표현(소유 수량자 등)을 쓴 패턴은 쓰이지 않으며, 칸에 빨간 테두리로 알린다. `\A`, `\z`, `\Z`, `\Q…\E`는 쓸 수 있다.
- 언어 목록에는 SQL을 담을 수 있는 언어와 Rocketbrain이 아는 방언만 있다. In literals가 실제로 쓰이는 곳은 Java 문자열뿐이다.
- 콘솔 편집기는 매개변수를 따로 칠하지 않는다. SQL 검사는 켜 둔 패턴을 매개변수로 읽으므로 그 자리에 문법 오류를 표시하지 않는다. 설정을 바꾸기 전에 있던 표시는 글을 고칠 때 새로 계산한다.
- IntelliJ IDEA 모드에는 이 화면이 없다. 확인한 IntelliJ IDEA의 설정에 없었기 때문이다. 저장한 설정은 두 모드에서 함께 쓰인다.
- 스크립트 파일을 통째로 실행하는 **Run SQL Script**는 지금처럼 값을 묻지 않는다.
