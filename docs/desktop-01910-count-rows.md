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
