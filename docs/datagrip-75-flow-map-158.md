# DataGrip 공식 75페이지와 기존 기능표 대조

2026-12-06 소스 요구사항 정리. [기계 검증 가능한 대응표](datagrip-75-flow-map-158.json)는 [공식 문서 본문 조사](datagrip-official-topic-census-20261202.json)의 `new-independent-flow` 75페이지를 URL·기록된 본문 해시와 함께 기존 96행 DataGrip 기능표에 연결한다. 한 페이지를 하나의 기능으로 세지 않았다.

| 조사 단위 | 수 |
| --- | ---: |
| 공식 문서 페이지 | 75 |
| 해당 페이지가 가리키는 고유 흐름 ID | 39 |
| 별도 후보 원장의 전체 흐름 ID | 42 |
| 42개 중 75페이지 밖에서 온 흐름 ID | 3 |
| 기존 96행에 세부 수락 항목으로 연결 | 3 |
| 독립된 세부 계약을 더 정리해야 함 | 35 |
| 선택한 파일 유형·플러그인·객체 조건을 먼저 확인해야 함 | 4 |
| 독립 흐름으로 잘못 중복 판정한 ID | 0 |
| 원본·Rocketbrain 설치본 동일 입력 수락 | 0 |

기존 행에 연결한 세 흐름은 메뉴·툴바 구성(`DG-095`), Documentation 창(`DG-039`), Structure 창(`DG-095`)이다. **연결은 완료 판정이 아니다.** 각 행에 열기·설정 변경·취소·결과·재시작 관문이 더 필요하다. 별도 계약 대상은 CLI 데이터 소스 관리, Drop 확인, TODO, 검사 프로필, 업데이트 흐름 등을 포함한다. 조건부 대상은 XSLT, Emmet, YAML, 선택 객체와 Scripted Extensions를 사용하는 코드 생성이다.

75페이지에 없는 세 ID는 그리드 셀의 SQL 표현식(`DG-NEW-GRID-CELL-EXPRESSION`), SQL 추출 리팩터링(`DG-NEW-SQL-EXTRACT-REFACTOR`), 폴더 비교·동기화(`DG-NEW-FOLDER-DIFF-SYNC`)다. 이들은 [42개 후보 원장](datagrip-p0-topic-triage-20261202.json)에 이미 있으며 이번 75페이지에서 새로 발견했다고 세지 않는다. `DG-NEW-FILE-SAVE-ACTIONS`에는 후보 원장이 연결한 추가 공식 URL 하나가 75페이지 밖에 있으므로 대응표에 따로 표시한다.

공급자 관련 흐름은 [51개 공급자 범위·16개 선택 공급자 단계 원장](datagrip-provider-stages-139.json)의 단계 키에 후보로만 연결했다. 공급자별 기능 수락은 0이다. [별도 세부 제안 원장](official-candidate-reconciliation-132.json)과 이름이 겹치는 후보도 대응표에서 참조할 뿐 합산하지 않는다. 공식 문서 본문 기록, 기능표 링크, 소스 시험은 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 같은 입력 결과를 대신하지 않는다.

`node scripts/build-datagrip-75-flow-map-158.mjs`는 후보 ID 42개, URL 75개, 기존 행 ID 96개, 공급자 단계 키와 대응표의 일치를 확인한다. 기존 `node scripts/check-reference-census.mjs`에서도 같은 검사를 수행한다. 원본·설치본 관찰 후 결정이 바뀌면 수동 결정표를 검토해 수정하고 `--write`로 JSON을 다시 생성해야 한다.
