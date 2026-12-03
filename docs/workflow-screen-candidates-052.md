# 화면 계약 후보: Java·DataGrip 일상 흐름 15개

2026-12-04. [181개 작업 흐름 연결표](workflow-screen-traceability-050.md)의 미정리 159개 가운데 18개를 다음 관찰 대상으로 정리했다. [기계 판독 후보](workflow-screen-candidates-052.json)에 새 화면 후보 14개와 기존 후보 연결 3개를 기록했다. 이 문서는 **선택된 화면 계약을 늘리거나 완료 관문을 올리지 않는다**. 기준은 여전히 181개 흐름, 선택 화면 45개·315관문, 설치본 동일 조건 완료 0/315다. 18개 흐름의 원본·Rocketbrain 설치본 입력 결과는 이번 문서에서 관찰되지 않았다.

| 작업 흐름 | 후보 화면 | 다음 원본 입력 |
| --- | --- | --- |
| IDEA-OFFICIAL-GAP-052 | 기존 Facets 후보와 P0-SCREEN-023의 추가 분기 | Project Structure와 Add Framework Support의 모듈·빌드 조건 |
| IDEA-OFFICIAL-GAP-122 | 기존 프로젝트 없는 Home 파일 후보 | Home에서 파일 열기·저장·신뢰·재시작 |
| IDEA-OFFICIAL-GAP-102 | 기존 두 제품 Bookmarks 후보 | Java 파일·줄 북마크 팝업과 실제 이동 |
| IDEA-OFFICIAL-GAP-124 | 새 프로젝트 기본 설정 | File > New Projects Setup > Settings for New Projects와 프로젝트별 Settings |
| IDEA-OFFICIAL-GAP-129 | Copy 대화창 | 클래스·파일·패키지·디렉터리별 대상/소스 루트와 취소 |
| IDEA-OFFICIAL-GAP-112 | Implement/Override 선택창 | Ctrl+I/Ctrl+O의 상속 후보, 옵션, 생성된 코드 |
| IDEA-OFFICIAL-GAP-082 | 도구창 Speed Search | Project·Structure·Commit·TODO 트리의 검색 필드, 확장 노드, Enter/Escape |
| IDEA-OFFICIAL-GAP-109 | 저장·되돌리기 | 자동 저장 트리거·Actions on Save·Undo/Local History, 외부 파일 충돌과 분리 |
| IDEA-OFFICIAL-GAP-110 | 인코딩·줄 끝 | 상태바 메뉴·Reload/Convert·설정 범위와 실제 파일 바이트 |
| IDEA-OFFICIAL-GAP-118, DG-NEW-MENU-TOOLBAR-CUSTOM | 두 제품 메뉴·툴바 편집 | 액션 트리의 추가·이동·삭제·복원과 실제 메뉴 위치 |
| DG-NEW-GRID-CELL-EXPRESSION | P0-SCREEN-010을 확장할 셀 SQL 표현식 화면 | 표현식 메뉴·Value Editor·서버 평가·빠른 작업 팝업 |
| DG-WF-CLOUD-DISCOVERY-001 | 클라우드 검색과 데이터 소스 생성 | 계정→DB 목록→Cloud 탭→연결, 비밀 제외 |
| DG-WF-DDL-MAPPING-001 | 일반/DDL 소스 매핑 | 범위 선택·DDL 파일·양방향 갱신/마이그레이션 |
| DG-NEW-DROP-OBJECT | Confirm Drop | 생성 SQL 편집·콘솔 열기·실행/취소 |
| DG-NEW-STRUCTURE-WINDOW | Structure 도구창과 팝업 | Alt+7/Ctrl+F12, 필터·정렬·대상 이동 |
| DG-NEW-PROJECT-ANALYSIS | 프로젝트 분석 진행 | 상태바→Processes, 일시 정지·제외·완료 |
| DG-NEW-SQL-EXTRACT-REFACTOR | SQL CTE/루틴 추출 | 두 진입점, 파라미터, Preview, 저장 결과 |

후보의 각 항목은 진입점, 활성 조건, 화면, 입력·취소, 오류, 성공, 재시작의 일곱 질문을 갖는다. 공식 2026.3 문서의 구체적인 근거는 [프로젝트 설정](https://www.jetbrains.com/help/idea/2026.3/configure-project-settings.html), [Copy 대화창](https://www.jetbrains.com/help/idea/2026.3/copy-dialog.html), [Implement](https://www.jetbrains.com/help/idea/2026.3/implementing-methods-of-an-interface.html)·[Override](https://www.jetbrains.com/help/idea/2026.3/overriding-methods-of-a-superclass.html), [Speed Search](https://www.jetbrains.com/help/idea/2026.3/speed-search-in-the-tool-windows.html), [저장·되돌리기](https://www.jetbrains.com/help/idea/2026.3/saving-and-reverting-changes.html), [인코딩](https://www.jetbrains.com/help/idea/2026.3/encoding.html)·[줄 끝](https://www.jetbrains.com/help/idea/2026.3/configuring-line-endings-and-line-separators.html), [두 제품 메뉴 편집](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html)·[DataGrip 메뉴 편집](https://www.jetbrains.com/help/datagrip/2026.3/customize-actions-menus-and-toolbars.html), [셀](https://www.jetbrains.com/help/datagrip/2026.3/cells.html), [클라우드](https://www.jetbrains.com/help/datagrip/2026.3/clouds.html), [DDL/VCS](https://www.jetbrains.com/help/datagrip/2026.3/databases-in-the-version-control-system.html), [Drop](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html), [Structure](https://www.jetbrains.com/help/datagrip/2026.3/code-structure.html), [프로젝트 분석](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html), [SQL 리팩터링](https://www.jetbrains.com/help/datagrip/2026.3/refactoring-source-code.html)이다.

기존 Craft Anything CLI 기록은 IntelliJ Settings의 일부 진입점과 DataGrip Home의 클라우드 **정적 행**을 포함하지만, 위 후보의 팝업·취소·오류·성공·재시작을 대조한 것은 아니다. 잠금 해제 알림 뒤 Craft Anything CLI의 클린룸 채널에서 원본 제품을 입력하고, 같은 fixture와 창 상태로 Rocketbrain 설치본을 누른 뒤 후보를 정식 화면 계약으로 채택하거나 수정한다. 첫 순서는 Create Test와 Clone 후속 흐름에 이어 프로젝트 기본 설정, Copy, 그리드 표현식, Confirm Drop, Cloud와 DDL Mapping이다.
