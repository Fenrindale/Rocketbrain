# DataGrip UI Reference 미연결 행 재분류

2026-12-06. [기계 판독 원장](datagrip-orphan-control-ledger-131.json)은 기존 [UI 연결 감사](ui-control-requirement-links-20261203.json)에서 ID가 연결되지 않았던 DataGrip **53페이지·593행**을 [공식 UI Reference 표](datagrip-ui-reference-controls-20261203.json)의 정확한 페이지·표·행 위치 및 원문 이름에 다시 연결한다. 공식 페이지의 SHA-256, 기존 적용 조건·후보 ID, 현재 소스 단서, 설치본 검증 상태를 서로 다른 필드에 둔다. 표 한 행이 곧 버튼이나 기능 한 개라는 뜻은 아니다.

| 기존 판정 | 행 | 이 원장에서의 의미 |
| --- | ---: | --- |
| 별도 흐름 후보 | 274 | 기존 ID로 행별 동작을 수용하지 않은 화면·도구창 |
| 조건부 별도 후보 | 61 | 해당 공급자·플러그인 조건부터 확인할 흐름 |
| 적용 범위 검토 | 56 | 파일 언어·연동·플러그인 조건이 미확정 |
| 고급 설정의 일반 옵션 | 89 | 옵션의 저장과 실제 결과를 별도 확인해야 함 |
| 고급 설정의 조건부 옵션 | 55 | 관련 기능 사용 시 확인해야 함 |
| Windows 검수에서 유보한 옵션 | 1 | macOS 전용 설정 |
| 매크로 참조 데이터 | 57 | UI 버튼 57개로 세지 않음 |

공식 표에서 **20행의 아이콘·배치 행은 텍스트 이름이 비어 있다**. 이들은 원본 창의 아이콘, 툴팁, 클릭 결과를 Craft Anything CLI로 확인할 때까지 의미를 확정하지 않는다. 공식 본문 설명까지 이번 단계에서 확인한 행은 **7개**, 앞선 검토에서 기대 효과가 기록된 행은 **추가 7개**다. 나머지는 공식 표의 이름과 위치만 근거로 보존한다. 원본과 Rocketbrain 설치본의 개별 행 입력 관찰 및 동일 조건 수락은 모두 **0**이다.

현재 소스에서 행별 실제 동작까지 제한적으로 확인한 것은 [Advanced Settings](https://www.jetbrains.com/help/datagrip/2026.3/advanced-settings.html)의 편집기 탭 더블클릭(`T13R4`)·검색 미리보기 최대 개수(`T14R2`)와 [Copy dialog](https://www.jetbrains.com/help/datagrip/2026.3/copy-dialog.html)의 세 필드(`T1R1`~`T1R3`)를 합친 **5행**이다. Copy의 디렉터리 Open in editor는 편집기 대신 Files 트리 선택으로 제한된다. `T1R3`에는 [디렉터리 전용 추가 7관문](datagrip-copy-directory-open-contract-133.json)을 연결했으며 원본·설치본 수락은 0/7이다. 다섯 행 모두 원본/설치본 대조가 끝난 것은 아니다. `T14R3`의 결과 과다 경고 기준은 별도 공식 옵션이고 현재 소스 동작을 행별로 확인하지 않았다. 공식 기본값은 미리보기 100개, 경고 기준 1000개다.

소스 텍스트와 원문 이름이 일치하는 단서가 있는 행은 **19개**다. 예를 들어 Shell Script 설정의 `Working directory`가 Java 실행 코드에, `Collapse all`이 SQL 실행 계획 코드에 있는 식의 이름 일치는 원본 DataGrip 화면의 해당 버튼 구현 근거가 아니다. 따라서 이 19개를 소스 연결률로 계산하지 않았다. 나머지 **531개** 비참조 행의 `not-row-verified-in-current-source`도 저장소 전체에 기능이 없다는 판정이 아니라, 이 행의 UI 진입점·상태·결과를 아직 코드 경로로 확정하지 못했다는 뜻이다.

다음 입력 수락에서는 Copy dialog의 실제 필드·복사 결과, [Log tab](https://www.jetbrains.com/help/datagrip/2026.3/log-tab.html)의 Branches·Commits·Changed Files·Details 배치와 선택 결과, [Run tool window](https://www.jetbrains.com/help/datagrip/2026.3/run-tool-window.html)의 재실행·중지·출력 탭을 먼저 대조한다. 현재 작성된 **행별 일곱 관문 수락 계약은 5개**이며 원본·설치본 수락은 아직 0이다. 다른 행도 진입점, 활성 조건, 팝업/대화상자, 입력·취소, 실패, 성공, 재열기·지속성의 구체적 계약이 필요하다.

원장은 다음 명령으로 재생성·검사한다. 소스가 바뀌면 문자열 단서도 바뀔 수 있으므로 병합 뒤 다시 생성한다.

```powershell
node scripts/build-datagrip-orphan-control-ledger-131.mjs
node scripts/build-datagrip-orphan-control-ledger-131.mjs --check
node --test test/ui-control-review.test.js
```
