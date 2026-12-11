# Desktop 0.187.0 Statements 팝업

0.187.0은 Ctrl+Enter로 하위 쿼리가 있는 문장을 실행할 때의 흐름을 원본 DataGrip처럼 바꾼다. 전에는 문장 안에 하위 쿼리가 하나라도 있으면 캐럿이 어디 있든 `Choose the SQL statement to execute.` 확인 창을 띄웠다. 이 창은 운영체제 창이라 0.185.0과 0.186.0 설치본 QA에서 WITH RECURSIVE 쿼리가 아무 반응 없이 멈춘 것처럼 보였다. 이제 캐럿이 하위 쿼리 괄호 안에 있을 때만 캐럿 아래에 Statements 목록을 띄운다.

## 원본 기록

DataGrip 2026.3의 SQLite 콘솔에서 `WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT x, x*2 AS y FROM c`를 두고 Ctrl+Enter를 눌러 UI 트리와 화면으로 기록했다.

- 캐럿이 문장 끝에 있으면 묻지 않고 문장 전체를 실행한다.
- 캐럿을 `x+1` 위에 두면 캐럿 바로 아래에 352×138 크기의 `Statements` 팝업이 뜬다. 가운데 정렬 제목 `Statements`, 목록, 왼쪽 아래 `Customize` 링크로 되어 있다.
- 목록은 작은 쿼리부터 큰 쿼리 순서다. `SELECT x+1 FROM c WHERE x<1200`, `SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200`, `WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT …`. 마지막 줄(문장 전체)이 골라져 있고 편집기에서 그 범위가 표시된다.
- 포커스는 목록에 있고, Escape를 누르면 아무것도 실행하지 않고 닫힌다.

## 바꾼 것

| 부분 | 원본 | 0.187.0 |
| --- | --- | --- |
| 묻는 때 | 캐럿이 하위 쿼리 안에 있을 때만 | 같음. 문장 끝이나 바깥 쿼리에 캐럿이 있으면 바로 실행한다 |
| 팝업 | 캐럿 아래 `Statements` 목록과 `Customize` | 같은 배치. 화면 아래쪽이 모자라면 캐럿 위로 연다 |
| 목록 | UNION 가지, 하위 쿼리, 바깥 하위 쿼리, 문장 전체 순서 | 같은 순서. UNION, INTERSECT, EXCEPT의 가지를 나눈다 |
| 고르기 | 문장 전체가 골라져 있고, 위아래 키와 Enter, 클릭으로 실행, Escape로 취소 | 같음. 고른 줄의 범위를 편집기에 표시한다 |
| Customize | 실행 설정으로 간다 | Settings의 Database > Query Execution > Execute 페이지를 연다 |

## 남은 차이

- 목록 줄의 SQL 색과 말줄임 위치는 원본과 다를 수 있다.
- 선택 영역이 있을 때나 `Smallest subquery or statement` 같은 다른 설정에서는 팝업을 띄우지 않는다. 설정 동작은 전과 같다.
- 원본은 문장 여러 개가 걸친 경우에도 같은 팝업을 쓰지만, Rocketbrain은 아직 하위 쿼리 경우에만 쓴다.

## 시험

- `test/query-execution-settings.test.js`: 캐럿이 바깥 쿼리나 문장 끝에 있으면 바로 실행하고, 괄호 안에 있을 때만 묻는다. 함수 호출 괄호는 하위 쿼리가 아니다. 원본 목록과 같은 후보 순서(UNION 가지, CTE 쿼리, 문장 전체)와 두 겹 하위 쿼리.
- `test/sql-statement-chooser.test.js`: 브라우저에서 팝업을 열어 제목, 목록, Customize, 캐럿 아래 위치, 목록 포커스, 처음 표시 범위를 보고, 아래 키, Enter, Escape, 클릭, 바깥 클릭, Customize를 누른다.

## 설치본 결과

설치본 0.187.0(확장 0.305.46)을 새 QA 상태(`s29-db`, `s30-db`)에서 MySQL 8.4 QA 콘솔로 열고 실제 CDP 키로 확인했다.

| 확인 | 결과 |
| --- | --- |
| 캐럿이 문장 끝 | `WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000) SELECT x, x*2 AS y FROM c`가 묻지 않고 바로 실행되어 500행과 `1-500 ▾`, `of 501+`가 보인다 |
| 캐럿이 `x+1` 앞 | 캐럿 바로 아래(352×145)에 `Statements` 팝업. `SELECT x+1 FROM c WHERE x<1000`, `SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000`, `WITH RECURSIVE …`이고 마지막 줄이 골라져 있으며 편집기에 문장 전체가 표시된다. 포커스는 목록에 있다 |
| 위 키 | 가운데 줄이 골라지고 편집기 표시가 그 범위로 줄어든다 |
| Escape | 팝업이 닫히고 아무것도 실행하지 않는다. 포커스는 편집기로 돌아간다 |
| 고르기 | `SELECT v * 10 AS w FROM (SELECT 1 AS v UNION ALL SELECT 2) t`에서 캐럿을 `2)` 앞에 두고 위 키와 Enter를 누르면 Output에 `rocketbrain_fixture> SELECT 1 AS v UNION ALL SELECT 2`, `2 rows retrieved starting from 1 in 1 ms`가 찍힌다 |
| Customize | Settings가 Database > Query Execution > Execute 페이지로 열린다 |

설치본에서 찾은 것:

- 500행보다 긴 결과를 받으면 0.187.0도 콘솔 연결을 닫고 `Session closed; reconnect explicitly before running another statement.`를 보인다. 다음 실행은 다시 연결을 묻는 운영체제 창에 걸린다. 원본은 연결을 그대로 둔다. 0.188.0에서 고친다.
