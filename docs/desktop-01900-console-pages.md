# Desktop 0.190.0 콘솔 결과의 다음 쪽과 시간 제한

0.190.0에서는 MySQL·MariaDB 콘솔 결과의 떠 있는 페이지 막대가 원본 DataGrip처럼 움직인다. First Page, Previous Page, Next Page, Last Page를 누르면 문장을 같은 콘솔에서 다시 실행하고 그 쪽을 서버에서 읽는다. Output에는 문장과 `500 rows retrieved starting from 501 in … ms (execution: …, fetching: …)`가 다시 쓰인다. 콘솔 문장의 5초 시간 제한도 없앴다.

## 원본 기록

DataGrip 2026.3의 SQLite 콘솔에서 `WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT x, x*2 AS y FROM c`를 실행했다. 이어서 Count Rows를 누르고 Next Page를 눌렀다. 화면은 숨은 데스크톱에서 관찰 에이전트로 읽었다.

```
[2026-12-11 10:27:09:042] main> WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT x, x*2 AS y FROM c
[2026-12-11 10:27:09:392] 500 rows retrieved starting from 1 in 350 ms (execution: 9 ms, fetching: 341 ms)
[2026-12-11 10:28:06:464] main> WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT COUNT(*) FROM c
[2026-12-11 10:28:06:469] completed in 5 ms
[2026-12-11 14:41:40:670] main> WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT x, x*2 AS y FROM c
[2026-12-11 14:41:41:013] 500 rows retrieved starting from 501 in 343 ms (execution: 23 ms, fetching: 320 ms)
```

- Next Page를 누르면 막대가 `501-1,000 ▾`, `of 1,200`이 되고, First Page와 Previous Page가 활성으로 바뀐다.
- Next Page는 같은 문장을 다시 실행하고, Output에 문장 줄과 `starting from 501` 줄을 쓴다.
- Count Rows는 마지막 SELECT를 `SELECT COUNT(*)`로 바꾼 문장을 서버에서 실행하고 `completed in 5 ms`를 쓴다.
- 원본에는 쿼리 시간 제한이 없다. 실행 중에는 Cancel Running Statements가 활성이다(0.186.0 문서의 Output 창 기록).

## 바꾼 것

| 부분 | 전 | 0.190.0 |
| --- | --- | --- |
| Next Page, Last Page | 받은 500행 안에서만 움직였다. 501번째 행 뒤는 볼 수 없었다 | 받은 행 밖의 쪽은 문장을 같은 콘솔에서 다시 실행해 서버에서 읽는다. 앞의 행은 읽고 버린다 |
| First Page, Previous Page | 받은 행 안에서만 움직였다 | 받은 행 밖이면 서버에서 다시 읽는다 |
| 행 번호 | 1부터 | 읽은 쪽의 위치부터(501, 1,001) |
| Output | 처음 실행만 쓰였다 | 쪽을 읽을 때마다 문장 줄과 `500 rows retrieved starting from 501 in …`가 쓰인다 |
| 쪽 크기 바꾸기 | 받은 행 안에서 다시 나눴다 | 받은 행이 새 첫 쪽을 다 담지 못하면 첫 행부터 다시 읽는다 |
| 쪽 읽기 조건 | 해당 없음 | 읽기 문장만 다시 실행한다. 쓰기 문장이나 매개변수를 쓴 실행 결과는 받은 행 안에서만 움직인다 |
| `WITH` 문장 분류 | 쓰기 가능으로 분류했다 | `SELECT`처럼 읽기로 분류한다. `WITH … UPDATE`, `WITH … DELETE`는 여전히 쓰기다 |
| 시간 제한 | 5초가 지나면 연결을 닫았다 | MySQL·MariaDB 콘솔은 사실상 없다(하루). 다른 엔진은 전처럼 5초다 |

## 남은 차이

- Count Rows는 여전히 클라이언트가 읽고 버린 행을 센다. 원본처럼 `SELECT COUNT(*)` 문장을 서버에서 실행하지 않고, Output에도 쓰지 않는다.
- 쪽을 읽는 동안 막대의 단추를 막지만, 결과 표에는 진행 표시가 없다.
- MySQL·MariaDB 외 엔진의 결과는 받은 행 안에서만 움직인다.

## 시험

- `test/mysql.test.js`: 콘솔 한도가 500행과 하루다. `skipRows: 500`은 501–1,000번째 행과 `startRow: 501`을, `skipRows: 1000`은 마지막 200행을 돌려준다. 쓰기 문장의 쪽 읽기와 음수 `skipRows`는 거부한다. `WITH` 읽기 문장은 쓰기가 아니고, `WITH … UPDATE`와 `WITH … DELETE`는 쓰기다.
- `test/results.test.js`: 1,200행 결과에서 Next Page가 `fetchPage(500, 500)`을 부르고 `501-1,000 ▾`, 첫 행 번호 501, `of 1,001+`를 보인다. Output에는 `500 rows retrieved starting from 501 in 4 ms (execution: 1 ms, fetching: 3 ms)`가 쓰인다. Last Page는 `1,001-1,200 ▾`와 200행을 보이고, Previous Page와 First Page도 서버에서 읽는다. 받은 행 안의 100행 쪽은 서버를 다시 부르지 않는다.
