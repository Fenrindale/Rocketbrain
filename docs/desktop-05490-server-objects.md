# 0.549.0 Database Explorer의 Server Objects

MySQL과 MariaDB 데이터 소스 아래, 스키마 다음에 **Server Objects**가 있다. 그 안에 서버의 정렬 규칙(`collations`)과 사용자(`users`)가 들어 있다. DataGrip 2026.3에서 MySQL 데이터 소스로 확인한 구조와 메뉴를 따른다.

## 줄

- 순서는 `collations`, `users`이고, 뒤에 개수가 붙는다.
- 정렬 규칙은 이름순이며 이름 속 숫자는 수로 비교한다. `cp850_bin`이 `cp1250_bin`보다 먼저 온다.
- 사용자 이름 뒤에 흐린 글씨로 호스트가 붙는다. 예: `rb_fixture @127.0.0.1`
- 다른 사용자를 볼 권한이 없는 계정으로 연결하면 자기 자신만 보인다. `users` 줄의 설명에 그 사실이 나온다.
- 목록은 데이터 소스가 연결되어 있을 때 한 번 읽고, **Refresh**를 하면 다시 읽는다. 이 줄을 보려고 새로 연결하지 않는다.
- 연결을 끊어도 줄은 남는다. 다시 시작한 뒤에는 정렬 규칙만 남는다. 사용자 목록은 디스크에 저장하지 않는다.
- Database Explorer의 View Options에서 **Server Objects**를 끄면 `collations`와 `users`가 데이터 소스 바로 아래에 놓인다. **Collations**를 숨길 수도 있다.

## 할 수 있는 일

| 줄 | 동작 |
|---|---|
| 사용자 | **Go to DDL**(`Ctrl+B`), **Generate DDL to Clipboard**·**to Query Console**, **Copy Reference**, **Quick Documentation**(`Ctrl+Q`) |
| 정렬 규칙 | **Copy Reference**, **Quick Documentation** |
| 모든 줄 | **New**의 콘솔과 스키마, **Refresh**, 보이는 스키마 고르기, **Run SQL Script…** |

사용자의 DDL은 이름과 호스트만 담는다.

```sql
-- auto-generated definition
create user rb_fixture@'127.0.0.1';
```

비밀번호, 인증 방식, 권한은 서버에서 읽지 않으며 DDL에도 나오지 않는다. 사용자를 여러 개 고르면 문장도 여러 개를 만든다.

## 원본과 다르거나 확인하지 못한 점

- **Modify User…**, **Rename…**, **Drop…**, **Object Actions**, **Find Usages**는 메뉴에 있지만 꺼 두었다. 사용자를 바꾸거나 지우려면 콘솔에서 SQL을 쓴다.
- 권한이 넓은 계정에서 원본이 보여 주는 다른 묶음과 역할(role)은 확인하지 못했다. MariaDB의 역할은 목록에서 뺀다. MySQL 8의 역할은 사용자와 구별되지 않아 사용자로 보인다.
- 원본 DataGrip에는 MariaDB 전용 드라이버가 없어 MariaDB 화면은 대조하지 못했다. MySQL과 같은 구조로 보인다.
- 원본의 `Copy Reference`가 사용자에서 어떤 글을 만드는지 보지 못했다. 여기서는 `이름@'호스트'`를 복사한다.
- 목록마다 4,000개까지 읽는다.

## 설치본 확인

이 버전은 0.552.0과 함께 묶어 공개한다. [Windows x64 빌드 52786924832](https://github.com/Fenrindale/Rocketbrain/actions/runs/52786924832)의 격리 설치본과 일회용 MySQL 8.4.13, MariaDB 11.4.8에서 각각 12건, 모두 **24건**을 확인했다. **Server Objects**의 두 묶음, 사용자와 호스트, 사용자의 메뉴와 DDL, 연결을 끊은 뒤에도 줄이 남는 것을 검사했다.
