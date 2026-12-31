# 0.560.0 결과를 표로 복사하고, Database Explorer에서 끌기

결과 도구 막대에서 꺼져 있던 `Copy to Database…`가 DataGrip 2026.3처럼 동작한다. Database Explorer의 줄은 편집기로 끌어 이름을 넣고, 스키마로 끌어 표를 복사할 수 있다.

## Copy to Database…

- `Export Data…` 오른쪽의 단추다. 문장의 결과와 표 데이터 탭에 모두 있다. 누르면 [Import 창](desktop-03150-export-import.md)이 열리고, 왼쪽 위에 `from: Result 1`, 그 아래에 `to: Result 1`이 있다.
- 받을 스키마는 `<Not Specified>`에서 시작한다. 스키마를 고르면 새 표의 이름이 `Result_1`이 된다. 표 데이터 탭은 그 표의 이름을 쓴다.
- 새 표의 형식은 결과 열의 형식이다. MySQL과 MariaDB에서는 `varchar(20)`, `decimal(12,3)`, `datetime(3)`, `bit(1)`, `varbinary(8)`처럼 길이까지 가져온다. 이름이 같은 두 열은 둘째 것이 `id_2`가 된다.
- 이미 있는 표를 고르면 이름이 같은 열을 먼저 잇는다. 스스로 세는 열은 `<Not mapped>`로 두고, 남은 열은 순서대로 잇는다. 텍스트 파일을 넣을 때와 표를 복사할 때도 같다.
- `from:` 줄을 고르면 문장이 나온다.
  - 결과의 모든 행이 표에 있으면 `Use cached data`가 켜져 있고, 보이는 행을 그대로 옮긴다. 끄면 문장을 다시 실행한다.
  - 행이 더 있거나 긴 값이 잘려 있으면 이 칸이 없고, 문장을 다시 실행해 모든 행을 옮긴다.
  - 문장을 고치면 고친 문장을 실행한다. 원래 문장으로 되돌리면 표에 있는 행을 다시 쓴다.
  - 여기서는 읽기만 하는 문장 하나만 쓸 수 있다.
- 다시 실행하면 안 되는 문장(`INSERT … RETURNING` 등)의 결과는 읽은 행만 옮긴다. 행이 더 있으면 `Only the 500 rows that were read can be copied.`라고 창에 나온다.

## Query Source

- Import 창의 `New` 목록에서 `Query Source`를 고를 수 있다. 데이터 소스의 스키마와 문장을 정하면 그 결과가 출발지가 된다.

## Database Explorer에서 끌기

- 줄을 편집기로 끌면 놓은 자리에 이름이 들어간다. 스키마와 표 이름은 앞에 붙지 않는다. 여러 줄은 고른 순서대로 한 줄에 하나씩 들어간다. `tables`나 `columns` 같은 묶음은 그 스키마나 표의 이름이다.
- 표와 뷰를 스키마나 `tables` 묶음에 놓으면 그 스키마를 받을 곳으로 하는 Import 창이 열린다. 다른 데이터 소스의 스키마여도 된다. 여러 표를 한 번에 놓을 수 있다.
- 파일을 스키마에 놓으면 새 표로, 표에 놓으면 그 표로 넣는 Import 창이 열린다. Windows 탐색기와 Project 창에서 끌 수 있다.

## 원본과 다르거나 확인하지 못한 것

- 이름이 이미 있으면 원본은 그대로 두었다가 OK에서 거절한다. Rocketbrain은 처음부터 비어 있는 이름을 제안한다.
- 원본은 `datetime(3)`을 `datetime`으로, `enum`을 `char`로 만들었다. Rocketbrain은 값이 잘리지 않도록 `datetime(3)`과 `varchar`로 만든다.
- 원본은 같은 스키마에 놓은 표를 받지 않았다. JetBrains의 설명서에는 된다고 적혀 있어 Rocketbrain은 받는다.
- 원본에서 표를 다른 스키마로 끄는 모습과 편집기에 글이 들어가는 모습은 보지 못했다. 앞의 것은 설명서를, 뒤의 것은 원본이 끌기에 싣는 글을 따랐다.
- 이름에 빈칸이 있어도 끌어 넣은 글에는 따옴표가 붙지 않는다.
- 데이터 소스 줄을 편집기로 끌면 원본은 설정을 XML로 넣는다. Rocketbrain은 아무것도 넣지 않는다.
- `Scripted Source`와 `Disable indexes and triggers`는 아직 꺼져 있다.

## 설치본 확인

이 버전은 0.562.0과 함께 묶어 공개한다. [Windows x64 빌드 52878697455](https://github.com/Fenrindale/Rocketbrain/actions/runs/52878697455)의 격리 설치본과 일회용 MySQL 8.4.13에서 **29건**을 확인했다. 결과를 새 표와 있는 표로 복사하는 것, 고친 문장의 미리보기와 실행, 화면에 다 나오지 않은 결과의 모든 행, 트리의 줄을 편집기와 스키마로 끄는 것을 검사했다.
