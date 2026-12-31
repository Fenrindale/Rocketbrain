# 0.569.0 PostgreSQL의 루틴·시퀀스·형식·트리거 정의

DataGrip 2026.3처럼 PostgreSQL의 함수, 프로시저, 집계, 시퀀스, 형식, 트리거의 정의를 연다. 지금까지 트리에는 이름만 있었다. Find Usages는 데이터베이스에 저장된 정의 안도 찾는다.

## Go to DDL

Database Explorer에서 줄을 고르고 `Ctrl+B`를 누르거나 행 메뉴의 `Go to DDL`을 고른다. 정의가 읽기 전용 탭으로 열리고 커서가 이름에 놓인다. 이름이 같은 함수는 인자가 다르면 탭도 따로다.

| 객체 | 글에 들어가는 것 |
| --- | --- |
| 함수·프로시저 | 인자, 반환 형식, `stable`·`strict`·`security definer`·`parallel`·`cost`·`rows`, `SET`, 언어, 본문, 주석, 소유자 |
| 집계 | 상태 함수와 형식, 마지막 함수, 처음 값 등 기본값이 아닌 것 |
| 시퀀스 | 형식, 시작 값, 범위, 간격, 캐시, 순환 중 기본값이 아닌 것, 소유한 열 |
| 형식 | enum, domain(제약 조건 포함), composite, range |
| 트리거 | 시점, 사건, 열, 조건, 옛 표·새 표 이름, 지연, 부르는 함수 |

서버에 문장이 저장되지 않는 것에는 첫 줄에 `-- auto-generated definition`이 붙는다.

## Generate DDL

- `SQL Scripts > Generate DDL to Clipboard`(`Ctrl+Shift+C`), `Generate DDL to Query Console`(`Ctrl+Alt+Shift+B`)이 이 줄들과 그 묶음(`routines`, `sequences`, `object types`, `triggers`)에서 된다. 이름 앞에 스키마가 붙는다.
- 여러 줄을 함께 골라도 된다. 표와 뷰를 섞어도 된다.
- **스키마의 스크립트가 온전해졌다.** 시퀀스, 형식, 표, 뷰, 루틴, 집계 순서로 적는다. 시퀀스의 소유 열은 그 표 바로 뒤에 온다.
- 다른 것이 만든 것은 빼고 적는다. `serial`·identity 열의 시퀀스, range 형식이 만든 함수, 확장이 만든 것이다. 확장이 있으면 그 이름을 알려 준다.
- 직접 만든 시퀀스를 기본값으로 쓰는 열을 `serial`로 적던 것을 고쳤다. 이제 본래 형식과 `default nextval(…)`로 적는다.

## 저장된 정의 안의 사용처

표, 뷰, 열, 트리거와 PostgreSQL의 루틴에서 `Find Usages`(`Alt+F7`)나 `Show Usages`(`Ctrl+Alt+F7`)를 하면, 연결된 PostgreSQL의 뷰, 루틴, 트리거, 외래 키도 찾는다. 결과를 누르면 그 정의가 열린다.

- 콘솔에 적은 `create function …`과 `do $$ … $$`의 본문도 읽는다. `SQL`과 `PL/pgSQL`로 쓴 것만 읽는다.
- `표%rowtype`, `표.열%type`도 사용처다.
- 다른 스키마의 루틴이 스키마 없이 적은 이름은, 그 스키마에 같은 이름이 있으면 그쪽을 뜻하는 것으로 본다.
- 연결되어 있지 않으면 연결하지 않고, 찾지 않았다고 알린다.

## 원본과 다른 것

- 내장 언어로 된 함수의 본문을 원본은 `-- missing source code`로 적는다. 여기서는 서버가 아는 이름을 적어 실제로 도는 문장이 된다.
- range 형식을 원본은 만들지 못한다고 적는다. 여기서는 `create type … as range`를 적는다.
- composite 형식의 `collate`, 꺼진 트리거의 `disable trigger`는 원본의 글에 없지만 여기에는 있다.

## 되지 않는 것

- PostgreSQL 10보다 오래된 서버. 스키마의 스크립트에는 전처럼 표와 뷰만 들어간다.
- 정의를 탭에서 고쳐 서버에 보내기, 루틴·시퀀스·형식을 창에서 만들거나 고치기
- 규칙(rules), 이벤트 트리거, 권한(GRANT). 트리거는 스키마나 표의 스크립트에 들어가지 않는다(원본도 같다). `triggers` 묶음에서 따로 만든다.
- Oracle, SQL Server, H2 등 다른 엔진의 루틴·시퀀스·형식 정의와, 그 엔진에 저장된 정의 안의 사용처
- 본문 안에서 문자열로 조립한 문장(`execute '…'`)과 따옴표로 감싼 본문 중 따옴표가 또 들어 있는 것의 사용처

## 확인하지 못한 것

- 원본의 이벤트 트리거, 프로시저의 `SET`, `SETOF`, window 함수, 권한이 있는 루틴의 글
- 문장은 실제 PostgreSQL 서버 한 판에서 돌려 보았다. 만든 스크립트를 빈 스키마에서 실행해 같은 객체가 생기는 것을 확인했다.

## 설치본 확인

이 버전은 0.572.0과 함께 묶어 공개한다. [Windows x64 빌드 52990003526](https://github.com/Fenrindale/Rocketbrain/actions/runs/52990003526)의 격리 설치본과 일회용 PostgreSQL 18.7에서 **13건**을 확인했다. 루틴·시퀀스·형식·트리거의 정의 열기, Generate DDL, 저장된 정의 안의 사용처를 검사했다.
