# Desktop 0.192.0 UNION 가지의 Statements 팝업

0.192.0에서는 최상위 UNION, INTERSECT, EXCEPT가 있는 문장에서 Ctrl+Enter를 누를 때 원본 DataGrip처럼 Statements 팝업으로 가지를 고르게 한다. 0.187.0은 괄호 안의 하위 쿼리에서만 물었다. 그래서 최상위 UNION은 캐럿이 어디 있든 문장 전체를 바로 실행했다.

## 원본 기록

DataGrip 2026.3의 SQLite 콘솔에 `SELECT n FROM big WHERE n <= 300 UNION ALL SELECT n FROM big WHERE n > 600 ORDER BY n`을 두었다. 캐럿 위치를 바꿔 가며 Ctrl+Enter를 누르고, 팝업 창을 관찰 에이전트로 찍었다.

| 캐럿 | 원본 |
| --- | --- |
| 첫 가지 안(`300` 앞) | `Statements` 팝업: `SELECT n FROM big WHERE n <= 300`, 문장 전체(골라짐) |
| 둘째 가지 안(`600` 앞) | `SELECT n FROM big WHERE n > 600`, 문장 전체(골라짐) |
| 문장 끝 | `SELECT n FROM big WHERE n <= 300`, 문장 전체(골라짐). ORDER BY가 없는 UNION도 같다 |
| 마지막 가지 뒤 ORDER BY 안 | 묻지 않고 문장 전체를 실행한다 |

- 문장 끝의 캐럿은 문장 시작에 있는 것처럼 후보를 고른다. 그래서 첫 가지가 나온다. 0.187.0 기록의 `WITH … SELECT … FROM c`도 문장 끝에서 바로 실행되는데, 문장 시작의 `WITH`에는 하위 쿼리도 가지도 없기 때문으로 맞아떨어진다.
- 둘째 가지 후보는 마지막 가지 뒤의 `ORDER BY n`을 포함하지 않는다.

## 바꾼 것

| 부분 | 전 | 0.192.0 |
| --- | --- | --- |
| 최상위 UNION, INTERSECT, EXCEPT | 캐럿 위치와 관계없이 문장 전체를 바로 실행했다 | 캐럿이 가지 안에 있으면 그 가지와 문장 전체를 Statements 팝업에 보인다 |
| 문장 끝의 캐럿 | 바로 실행했다 | 문장 시작 위치로 후보를 골라 첫 가지와 문장 전체를 보인다. 가지가 없는 문장은 전처럼 바로 실행한다 |
| 마지막 가지 뒤 ORDER BY, LIMIT | 해당 없음 | 묻지 않고 문장 전체를 실행한다 |
| 가지 안의 하위 쿼리 | 하위 쿼리와 문장 전체 | 하위 쿼리, 그것을 담은 가지, 문장 전체 순서 |

팝업의 모양과 키, Customize는 0.187.0과 같다.

## 남은 차이

- `WITH … SELECT … UNION SELECT …`처럼 WITH 뒤에 오는 최상위 UNION의 첫 가지 후보에는 WITH 절이 함께 들어간다. 원본에서는 관찰하지 않았다.
- 캐럿이 `UNION` 낱말 위에 있으면 바로 실행한다. 원본에서는 관찰하지 않았다.

## 시험

- `test/query-execution-settings.test.js`: 원본 기록의 네 캐럿 위치가 같은 후보와 결정을 낸다. 세미콜론이 붙은 INTERSECT 문장도 끝에서 첫 가지를 고른다. 후보 범위가 편집기 원문과 맞고, 가지 안의 하위 쿼리는 하위 쿼리, 가지, 문장 전체 순서다. 가지 없는 WITH 문장은 끝에서 바로 실행한다.

## 설치본 결과

설치본 0.192.0(확장 0.305.51)을 새 QA 상태(`s35-db`)에서 MySQL 8.4 QA 콘솔로 열었다. `SELECT 1 AS n FROM dual WHERE 1 = 1 UNION ALL SELECT 2 FROM dual WHERE 2 > 1 ORDER BY n`을 입력하고 캐럿을 옮겨 가며 실제 CDP 키로 Ctrl+Enter를 눌렀다.

| 캐럿 | 설치본 |
| --- | --- |
| 첫 가지 안(`1 = 1` 앞) | `Statements` 팝업: `SELECT 1 AS n FROM dual WHERE 1 = 1`, 문장 전체(골라짐) |
| 둘째 가지 안(`2 > 1` 앞) | `SELECT 2 FROM dual WHERE 2 > 1`, 문장 전체(골라짐) |
| 문장 끝 | `SELECT 1 AS n FROM dual WHERE 1 = 1`, 문장 전체(골라짐) |
| ORDER BY 안(`BY n` 앞) | 팝업 없이 문장 전체를 실행했다. Output에 `2 rows retrieved starting from 1` |
| 둘째 가지에서 ArrowUp, Enter | 그 가지만 실행했다. Output에 `SELECT 2 FROM dual WHERE 2 > 1`, `1 row retrieved starting from 1` |

네 캐럿 위치 모두 원본 기록과 같은 후보와 결정을 냈다.
