# 작업 흐름 184개와 선택 화면 계약 46개의 연결

2026-12-05 생성 연결표를 다시 검사한 현재 분류는 **선택 화면 연결 22개·제한된 소스 근거만 있는 흐름 24개·화면/흐름 소스 연결 미정리 138개**다. 아래 0.78과 이전 회차의 수치는 각 당시 기록이다. 소스 근거는 원본·설치본의 같은 입력 수락이 아니며 선택 화면 **0/322관문**은 그대로다.

0.78 정적 소스 재감사에서 우선순위 P1인 DataGrip 흐름 다섯 개의 실제 파일·심벌 근거를 [별도 오버레이](workflow-static-source-evidence-078.json)에 기록했다. 메뉴·툴바 구성, 그리드 SQL 표현식, Structure, Confirm Drop, 플러그인 관리다. [생성 연결표](workflow-screen-traceability-050.json)는 선택 화면 연결 **22개**, 제한된 소스만 확인된 흐름 **7개**, 화면/소스 연결 미정리 **155개**다. 다섯 개 모두 부분 소스이며 원본·설치본 같은 입력 수락은 **0/322**다. `P0-SCREEN-029`의 GitHub 계정 설정·복수 계정 소스 설명도 0.77 코드에 맞춰 고쳤으나 화면 상태는 계속 부분 구현이다.

0.74 `IDEA-WF-DECLARATION-NAVIGATION-001`의 역사적 [화면 후보](workflow-screen-candidates-068.json)를 [선택 계약 `P0-SCREEN-046`](p0-screen-contracts-round9-20261204.md)에 연결했다. 당시 [기계 판독 연결표](workflow-screen-traceability-050.json)는 184개 중 선택 화면 연결 22개, 직접 소스만 있는 흐름 2개, 화면/소스 연결 미정리 160개였다. P0 흐름 21개 모두 선택 화면 계약이 있지만 그 계약의 실제 원본·설치본 대조는 끝나지 않았다. 동일 조건 설치본 완료는 화면 **0/322**다.

0.68 [역대조](requirements-crosswalk-068.md)에서 작업 흐름 2개를 추가하고 [기계 판독 원장](workflow-screen-traceability-050.json)을 다시 생성했다. 현재 연결 판정은 선택 화면 21개, 직접 소스 근거만 있는 것 2개, 화면/소스 연결 불확실 160개다. 신규 IntelliJ 프로젝트 분석은 [화면 후보](workflow-screen-candidates-068.json)에, DataGrip 사용자 드라이버 관리는 `P0-SCREEN-030`에 연결했다. 선택 화면은 45개·315관문 그대로이며 동일 조건 설치본 완료는 0/315다. 아래의 20/2/159는 0.50 당시 분모 181개에 대한 기록이다.

0.53 [나머지 141개 계열 분류](workflow-family-census-053.md)를 추가해 아래 미정리 159개 모두에 관찰할 화면·팝업 계열 또는 화면 외 CLI 계약의 후보를 배정했다. 계열 배정은 정식 화면 계약 연결이나 원본·설치본 검증이 아니므로 아래 분류 수치도 유지한다.

0.52 [후속 화면 계약 후보](workflow-screen-candidates-052.md)에 아래 미정리 159개 중 우선 18개의 검수 질문을 추가했다. 이 후보는 정식 선택 화면 계약이나 직접 소스 근거로 승격하지 않았으므로 아래 20/2/159 분류와 설치본 완료 0/315는 그대로다.

2026-12-03의 0.49 소스 고정본을 대상으로 한 0.50 요구사항 감사다. [기계 판독 원장](workflow-screen-traceability-050.json)은 canonical 작업 흐름 181개를 선택된 P0 화면 계약 45개에 **명시된 ID**로만 연결한다. 각 흐름의 원래 일곱 관문 문장이 있다고 해서 그 흐름의 화면 배치·팝업이 선택 화면 계약에 포함된 것은 아니다.

| 연결 판정 | 작업 흐름 | 뜻 |
| --- | ---: | --- |
| 선택 화면 계약에 명시적으로 연결 | 20 | 화면별 일곱 관문을 검수할 위치가 정해짐. P0 흐름 19개 전부와 P1 흐름 1개다. |
| 직접 소스 근거만 있고 선택 화면 계약 없음 | 2 | 해당 흐름의 정적 경로가 기록됐지만 화면·입력 동등성은 미검증이다. |
| 화면 계약과 직접 소스 근거 모두 미정리 | 159 | 기준 기능 연결이나 공식 문서가 있어도 작업 흐름 단위의 화면 계약·정적 근거를 이 원장에서 찾지 못했다. 기능 미구현 판정은 아니다. |

BOTH-WF-BOOKMARKS-001과 DG-FN-ORACLE-DEBUG-001이 소스만 있는 두 흐름이다. 159개는 [JSON 원장](workflow-screen-traceability-050.json)에 ID·우선순위·기준 기능 맥락·공식 자료·근거 파일을 남겼다. 관련 기준 기능의 과거 implemented 표시는 개별 흐름의 화면 수락이나 실제 설치본 입력으로 승격하지 않았다. 선택된 화면의 원본·Rocketbrain 같은 조건 완료는 **0/315관문**이며, 이 감사로 숫자가 오르지 않는다.

## 다음 화면 계약 후보 3개

[후보 일곱 관문](workflow-screen-proposals-050.json)은 현재 선택 45개에 추가하지 않았다. 두 IntelliJ 후보는 기존 프로젝트 진입의 경계 화면이고, Bookmarks 후보는 두 제품의 파일·줄 탐색 팝업을 따로 검수한다.

| 후보 ID | 연결할 작업 흐름 | 공식 근거와 확인할 화면 |
| --- | --- | --- |
| P1-SCREEN-CAND-IDEA-HOME-FILE-050 | IDEA-OFFICIAL-GAP-122 | [프로젝트 없는 Home 파일 편집](https://www.jetbrains.com/help/idea/2026.3/files-without-project.html)의 왼쪽 Open/New, Trust File, 언어 변경, Save As, 재시작 탭 복원 |
| P1-SCREEN-CAND-IDEA-FACETS-050 | IDEA-OFFICIAL-GAP-052 | [기존 모듈에 Facet 추가](https://www.jetbrains.com/help/idea/2026.3/adding-support-for-frameworks-and-technologies.html)의 Project 선택, Add Framework Support, Project Structure의 Facets/Detection. 공식 문서는 Maven·Gradle 모듈의 변경을 빌드 파일에서 하도록 구분한다. |
| P1-SCREEN-CAND-BOTH-BOOKMARKS-050 | BOTH-WF-BOOKMARKS-001 | [IntelliJ Bookmarks](https://www.jetbrains.com/help/idea/2026.3/bookmarks.html)와 [DataGrip Bookmarks](https://www.jetbrains.com/help/datagrip/2026.3/bookmarks.html)의 F11/Ctrl+F11, Shift+F11, mnemonic 팝업, Bookmarks 도구창과 정확한 파일·줄 이동 |

후보의 위치·조건·취소·오류·성공·재시작 문장은 공식 설명을 바탕으로 만든 **검수 질문**이다. 원본 제품의 버튼 위치나 설치본 결과를 직접 관찰했다는 뜻이 아니다. Windows 잠금 해제 알림 뒤 Craft Anything CLI --clean-room으로 원본을 입력하고 Rocketbrain 설치본과 같은 상태에서 비교해야 canonical 화면 계약으로 채택할 수 있다. 공식 DataGrip 2026.3 Bookmarks 문서는 Files 도구창을 Alt+4로 안내하므로 이 입력도 설치본에서 확인한다.

~~~powershell
node scripts/workflow-screen-traceability-050.mjs --check
node --test test/workflow-screen-traceability-050.test.js
~~~
