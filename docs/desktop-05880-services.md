# 0.588.0 데이터베이스 모드의 Services 창

데이터베이스 모드의 `Services`가 DataGrip 2026.3의 창과 같은 모양과 같은 방식으로 움직인다. 세션이 있는 데이터 소스, 그 아래 세션, 그 아래 그 세션을 쓰는 콘솔과 파일과 데이터 탭이 한 트리에 있다.

## 트리

- 줄의 차례: 데이터 소스는 이름 차례, 세션은 새것이 위다. 세션이 없는 데이터 소스는 나오지 않는다.
- 세션과 콘솔 뒤의 회색 글은 마지막 문장에 걸린 시간이다. 문장이 도는 동안에는 아이콘이 돌고 초를 센다. `Commit`이나 `Roll back` 뒤에는 시간이 없어진다.
- 연결된 세션과 콘솔의 아이콘에는 초록 점이 있다. 연결하기 전의 콘솔도 점 없이 나온다.
- 콘솔을 열거나 문장을 실행하면 그 줄이 저절로 선택된다. 초점은 편집기에 그대로 있다.
- 콘솔의 편집기를 닫아도 세션과 열린 트랜잭션은 남고, 줄도 남는다. 줄에서 `F4`를 누르거나 두 번 누르면 편집기가 다시 열린다.
- 선택한 줄이 없어지면 그 위의 줄이 선택된다. 마지막 줄이 없어지면 창이 닫힌다.

## 줄마다 하는 일

왼쪽의 세로 단추와 오른쪽 단추 메뉴에 같은 일이 있다. 지금 할 수 없는 것은 꺼져 있고, 마우스를 올리면 까닭이 나온다.

| 줄 | 할 수 있는 일 |
| --- | --- |
| 데이터 소스 | `Jump to Query Console…`(`Ctrl+Shift+F10`), `Properties`(`Ctrl+Alt+Shift+S`), `Deactivate`(`Ctrl+F2`), `Close All Sessions`, `Delete…` |
| 세션 | `Tx Mode`, `Commit`(`Ctrl+Alt+Shift+Enter`), `Roll back`, `Cancel Running Statements`(`Ctrl+F2`), `Rename Session`(`Shift+F6`), `Close Session`, `Delete…` |
| 콘솔, 파일, 데이터 탭 | `Tx Mode`, `Commit`, `Roll back`, `Cancel Running Statements`, `Switch Session`, `Jump to Source`(`F4`), `Delete…` |

- `Tx Mode`는 `Auto`와 `Manual`, 그리고 그 서버의 격리 수준을 보여 준다. 트랜잭션이 열려 있는 동안에는 꺼져 있다.
- `Switch Session`은 콘솔을 같은 데이터 소스의 다른 세션이나 새 세션으로 옮긴다. 아무도 쓰지 않게 된 세션은 끝난다.
- 세션에 이름을 주면 그 콘솔 뒤에 `[session: 이름]`이 붙는다.
- `Close Session`은 그 콘솔의 편집기도 닫는다.
- `Escape`는 편집기로 돌아간다. 콘솔 줄에서 `Enter`는 원본처럼 아무 일도 하지 않는다.

## 트리 옆

- 데이터 소스: 방언, 서버와 드라이버의 판, 이름의 대소문자, 스키마. 아는 것만 적는다.
- 세션: 그 세션의 모든 콘솔이 쓴 출력. 오른쪽에 `Soft-Wrap`, `Scroll to End`, `Clear All`이 있다.
- 콘솔: 그 콘솔의 출력.
- `Settings > Database > Query Execution > Output and Results`에서 `Show results in`을 `Services tool window`로 고르면, 콘솔 옆에 그 콘솔의 `Output`과 결과 탭이 선다. 따로 만든 사본이 아니라 `Database Output`에 있던 그 화면이다. 다른 줄을 선택해도 고치던 표는 남아 있다. 트리의 폭은 어느 줄에서나 같고, 경계를 끌어 바꾼 폭은 프로젝트마다 기억한다. 트리를 숨기면 결과가 창 전체를 쓴다. 창은 그대로 Services이므로 제목과 `Options`, `Hide`가 남고, 창을 닫았다 다시 열거나 기본 배치로 되돌려도 결과는 그 자리에 있다. 콘솔이 하나뿐인 세션은 한 줄로 나온다.

## 탭과 설정

- `Open in New Tab`은 줄을 창의 탭으로 옮긴다. 줄을 창의 제목으로 끌어도 된다. 탭을 닫으면 줄이 트리로 돌아온다.
- 창의 `⋮`에 `Navigate with Single Click`, `Always Select Opened Element`, `Always Select Active Service`, `Show Services Tree`(`Ctrl+Shift+T`), `Configure Services Tool Window`가 있다. 프로젝트마다 따로 기억한다.
- 새 설정 `Open a new Services tab for each session`은 창이 열려 있는 동안 생긴 세션마다 탭을 하나씩 만든다. 처음에는 꺼져 있다.

## 원본과 다른 것

- **커밋하지 않은 일이 있으면 묻는다.** 원본은 `Close Session`, `Close All Sessions`, `Deactivate`에서 묻지 않고 되돌린다. 여기서는 한 번 묻는다. 보내지 않은 표의 수정과, 결과를 알 수 없게 끊긴 쓰기도 그렇다. `Delete…`는 원본처럼 늘 묻고, 잃는 것이 있으면 그 질문에 적는다.
- 연결 없이 연 콘솔은 편집기가 열려 있는 동안만 줄이 있다. 원본은 `Deactivate` 뒤에 모든 줄을 남긴다.
- `Add Service`에 `Query Console…`이 있다. 원본에는 실행 구성만 있고, 그것은 여기서 꺼져 있다.
- 결과를 Services에 두어도 `Database Output` 단추는 도구 창 막대에 남는다. 누르면 Services에서 결과를 보여 준다.
- 데이터 소스와 콘솔의 아이콘은 엔진의 그림이 아니다.
- MySQL과 MariaDB의 데이터 소스에는 드라이버의 이름이 나오지 않는다.

## 되지 않는 것

- `Open in Separate Tool Window`, 세션 출력의 `Print…`, `Configure Services Tool Window`에서 종류를 옮기는 일. 있지만 꺼져 있다.
- 콘솔을 끌어서 다른 세션으로 옮기기. `Switch Session`을 쓴다.
- 데이터 탭의 `Switch Session`과 격리 수준
- 연결이 없는 세션에서 `Tx Mode`

## MySQL과 MariaDB의 실행 취소

`Cancel Running Statements`는 MySQL과 MariaDB에서 문장만 멈추지 않고 그 콘솔의 연결을 끊는다. 이 버전에서 생긴 것이 아니라 콘솔의 실행 취소가 전부터 그렇다.

- 서버는 취소를 바로 알지 못한다. 시험에서 `select sleep(60)`은 두 서버에서 모두 약 5초 더 돌았다. 다른 문장은 재지 않았다. **취소한 쓰기는 서버에서 끝까지 실행될 수 있으니** 다시 실행하기 전에 표를 확인해야 한다.
- 열린 트랜잭션, 임시 표, 세션 변수는 없어진다.
- 줄은 초록 점 없이 남고, 다음 문장은 거절된다. 까닭은 `Output`에 나온다. 명령 팔레트의 `Reconnect Console Session`으로 다시 연결한다.
- PostgreSQL에서는 문장이 서버에서 곧 끝난다.

## 확인하지 못한 것

- 원본에서 보지 못한 것: 서버가 연결을 끊은 세션, 세션이 있는 동안 지운 데이터 소스, `Open a new Services tab for each session`의 움직임, 트랜잭션이 열린 채 프로젝트를 닫는 일. 이름과 비슷한 창에 맞추어 정했다.
- 실제 서버로는 PostgreSQL, MySQL, MariaDB에서 시험했다. 세 서버에서 문장과 오류, `Manual`과 `Commit`과 `Roll back`, 격리 수준, 실행 취소, 새 세션, `Close Session`을 확인했다. 편집기를 닫고 다시 열기와 `Deactivate`는 PostgreSQL에서만 확인했다. 나머지 엔진은 이번에 돌려 보지 않았다.

## 설치본 확인

이 버전은 0.592.0과 함께 묶어 공개한다. [Windows x64 빌드 53216987705](https://github.com/Fenrindale/Rocketbrain/actions/runs/53216987705)의 격리 설치본과 실제 PostgreSQL에서 **46건**을 확인했다. 콘솔을 실행하고, 실패시키고, 취소하고, 커밋하고, 세션을 바꾸고 닫는 동안의 트리와 그 옆의 결과, 창의 옵션, 편집기를 닫은 콘솔을 검사했다. MySQL과 MariaDB는 실제 서버로 하는 소스 시험까지만 했다.

그 시험에서 0.500.0부터 있던 결함을 찾아 고쳤다. 저장하지 않고 연결한 MySQL·MariaDB의 콘솔과 표가 Services에 나오지 않았고, 거기서 연결을 끊으면 Database Explorer에서 앞에 있던 다른 연결이 끊길 수 있었다.
