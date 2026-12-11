# Desktop 0.191.0 서버에서 세는 Count Rows

0.191.0에서는 MySQL·MariaDB 콘솔 결과의 떠 있는 페이지 막대에서 Count Rows(`of 501+`)를 누르면 원본 DataGrip처럼 COUNT 문장을 같은 콘솔에서 실행한다. 그 수를 `of 1,200`처럼 보이고, Output에는 COUNT 문장과 `completed in N ms`를 쓴다. 전에는 클라이언트가 읽고 버린 행을 셌다. 그래서 행이 아주 많아 연결이 닫힌 결과는 셀 수 없었다.

## 원본 기록

DataGrip 2026.3의 SQLite 콘솔에 1,200행 표 `big(n, label)`을 두고, 쿼리 모양별로 실행한 뒤 Count Rows를 눌렀다. 화면은 숨은 데스크톱에서 관찰 에이전트로 읽었다.

| 실행한 문장 | Count Rows가 실행한 문장 |
| --- | --- |
| `SELECT n, label FROM big WHERE n > 0 ORDER BY n` | `SELECT COUNT(*) FROM big WHERE n > 0` |
| `WITH RECURSIVE c(x) AS (…) SELECT x, x*2 AS y FROM c` | `WITH RECURSIVE c(x) AS (…) SELECT COUNT(*) FROM c` |
| `SELECT n % 600 AS k, MAX(label) AS m FROM big GROUP BY k ORDER BY k` | `SELECT COUNT(*) FROM (SELECT n % 600 AS k, MAX(label) AS m FROM big GROUP BY k) t` |
| `SELECT DISTINCT n % 700 AS k FROM big` | `SELECT COUNT(*) FROM (SELECT DISTINCT n % 700 AS k FROM big) t` |
| `… UNION ALL … ORDER BY n` | `SELECT COUNT(*) FROM (… UNION ALL … ORDER BY n) t` |
| `SELECT n, label FROM big ORDER BY n LIMIT 900` | `SELECT COUNT(*) FROM big  LIMIT 900` |

- Output에는 COUNT 문장 줄과 `completed in 3 ms`가 쓰인다. `1 row retrieved`로 쓰지 않는다.
- 단순한 SELECT는 선택 목록을 `COUNT(*)`로 바꾸고 ORDER BY를 뺀다. GROUP BY와 DISTINCT는 ORDER BY를 뺀 쿼리를 `t`로 감싼다. UNION은 문장을 그대로 감싼다.
- LIMIT가 있으면 원본은 COUNT 문장 뒤에 LIMIT를 그대로 붙인다. 이 COUNT는 LIMIT와 관계없이 전체 행을 센다.

## 바꾼 것

| 부분 | 전 | 0.191.0 |
| --- | --- | --- |
| Count Rows | 클라이언트가 페이지 뒤에서 읽고 버린 행을 셌다 | 위 표의 규칙으로 만든 COUNT 문장을 같은 콘솔에서 실행한다 |
| Output | 쓰지 않았다 | COUNT 문장 줄과 `completed in N ms` |
| 센 뒤 | `of 1,200`. 다른 쪽을 읽으면 다시 `of 501+` | 다른 쪽으로 가도 `of 1,200`을 유지하고, Last Page가 마지막 쪽을 안다 |
| 연결을 닫은 아주 긴 결과 | 셀 수 없었다 | 다시 연결한 뒤 서버에서 센다 |

## 남은 차이

- LIMIT가 있는 쿼리는 `SELECT COUNT(*) FROM (SELECT 1 FROM … LIMIT 900) t`로 센다. 원본은 `SELECT COUNT(*) FROM big  LIMIT 900`으로 전체 행을 센다. 원본 문장 모양은 따르지 않고, 결과에 나온 행 수를 센다.
- 문자열 안에 역슬래시가 있는 쿼리, `SHOW` 같은 행 쿼리가 아닌 문장, MySQL·MariaDB 외 엔진의 결과는 전처럼 클라이언트가 센다.

## 시험

- `test/count-rows-sql.test.js`: 원본 기록의 다섯 모양이 원본과 같은 COUNT 문장이 된다. LIMIT 쿼리는 행 수를 센다. 괄호 안의 `FROM`, `ORDER BY`, 문자열은 건드리지 않는다. 행 쿼리가 아닌 문장, `FOR UPDATE`, `INTO`, 괄호가 맞지 않는 문장에는 COUNT 문장이 없다.
- `test/results.test.js`: 전체 수를 모르는 결과에서 Last Page가 비활성이다. Count Rows가 서버 COUNT를 한 번 부르고 `of 1,200`을 보인다. Output에는 `SELECT COUNT(*) FROM twelve_hundred_served`와 `completed in 3 ms`가 쓰이고, Last Page가 활성이 된다. Next Page 뒤에도 `of 1,200`을 유지한다.

## 설치본 결과

설치본 0.191.0(확장 0.305.50)을 새 QA 상태(`s34-db`)에서 MySQL 8.4 QA 콘솔로 열었다. 600행 CTE를 두 번 이어 붙인 1,200행 쿼리를 실행했다. 실행한 문장은 `WITH RECURSIVE c(x) AS (…) SELECT a.x + b.k * 600 AS n FROM c a JOIN (SELECT 0 AS k UNION ALL SELECT 1) b ORDER BY n`이다. 페이지 막대 단추는 실제 CDP 마우스로 눌렀다.

| 누른 것 | 막대 | 표 |
| --- | --- | --- |
| 실행 직후 | `1-500 ▾`, `of 501+`, Next Page, Last Page | 500행, 첫 행 1 |
| Count Rows | `1-500 ▾`, `of 1,200` | 그대로 |
| Next Page | `501-1,000 ▾`, `of 1,200` | 500행, 첫 행 501 |
| Last Page | `1,001-1,200 ▾`, `of 1,200`, Next Page와 Last Page 비활성 | 200행, 첫 행 1001 |

```
[2026-12-11 16:08:47:448] rocketbrain_fixture> WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<600) SELECT COUNT(*) FRO…
[2026-12-11 16:08:47:470] completed in 13 ms
[2026-12-11 16:08:53:019] rocketbrain_fixture> WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<600) SELECT a.x + b.k * …
[2026-12-11 16:08:53:029] 500 rows retrieved starting from 501 in 1 ms (execution: 1 ms, fetching: 1 ms)
[2026-12-11 16:08:58:573] rocketbrain_fixture> WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<600) SELECT a.x + b.k * …
[2026-12-11 16:08:58:583] 200 rows retrieved starting from 1001 in 1 ms (execution: 1 ms, fetching: 0 ms)
```

Count Rows는 WITH 절을 그대로 두고 선택 목록을 `COUNT(*)`로 바꾼 문장을 실행했다. Output에는 원본처럼 `completed in N ms`가 쓰였다. 센 수는 Next Page와 Last Page 뒤에도 남았다.
