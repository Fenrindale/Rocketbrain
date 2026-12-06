# DataGrip 화면 후보 소스 재대조

2026-12-05. [기존 25개 후보 감사](datagrip-ui-reference-source-audit-104.md)는 `afe2f5d9` 시점 기록이다. 그 뒤 TODO 설정·도구창, SQL Documentation 도구창, SQL Inlay Hints의 제한된 경로를 추가했다. [항목별 변경](datagrip-ui-reference-source-delta-104.json)은 6개 후보의 소스 판정을 갱신한다.

| 소스 판정 | 이전 | 현재 |
| --- | ---: | ---: |
| 전용 경로 일부 있음 | 3 | 9 |
| 연관 경로만 있거나 필드가 부족함 | 10 | 9 |
| 조사한 등록 범위에서 전용 경로 미발견 | 12 | 7 |

TODO 패턴·필터·설정·도구창 4개, SQL Documentation 1개, SQL Inlay Hints 1개의 진입점이 생겼다. 각 기능의 제한은 [TODO](datagrip-todo-source-104.md), [SQL Documentation](datagrip-sql-documentation-source-104.md)와 소스·시험 파일에 기록했다. 원본 DataGrip 화면, Rocketbrain 설치본의 같은 입력, 설정 저장 뒤 재시작은 새로 검증하지 않았다. 후보 25개와 기존 P0 46화면·322관문은 별도 원장으로 유지하며 동일 입력 수락은 각각 **0/25**, **0/322**다.
