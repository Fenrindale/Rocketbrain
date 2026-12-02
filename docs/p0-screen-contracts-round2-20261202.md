# 다음 P0 화면 감사 2: 설정·탐색·리팩터링·콘솔·그리드

2026-12-02 기준. [앞선 다섯 화면](p0-screen-contracts-provider-audit-20261202.md)과 겹치지 않는 **화면 흐름 다섯 개**를 IntelliJ IDEA·DataGrip 2026.3 공식 도움말(`D`)과 Rocketbrain 소스(`S`)에 대조했다. 각 흐름의 진입·활성 조건·화면/팝업·입력/취소·오류·성공·재시작 **7개 관문, 총 35개**를 아래에 적는다. 원본 설치본 전체 흐름 재생(`O`) 0개, 같은 버전 Rocketbrain 설치본과의 화면·동작 동등성 확인(`I`) 0개다. 기존 화면 캡처는 개별 정적 위치만 보여 준다. 사용자 세션은 앞선 점검에서 잠금 상태였고 새 화면 클릭은 수행하지 않았다.

## 1. IntelliJ Settings와 Plugins

[공식 Settings](https://www.jetbrains.com/help/idea/2026.3/settings-preferences-dialog.html)는 상단 검색, 왼쪽 계층, 프로젝트별 표시, 오른쪽 설정, 하단 **OK/Apply/Cancel**의 서로 다른 저장 동작을 명시한다. [공식 Plugins](https://www.jetbrains.com/help/idea/2026.3/managing-plugins.html)는 설치된/내장/Marketplace 목록, 설치·업데이트·활성/비활성·로컬 파일·사용자 저장소와 재시작 결과를 다룬다. `S`: `desktop/workbench/rocketbrainTitlebar.ts`의 Settings 버튼은 Code OSS `workbench.action.openSettings`를 호출한다. 같은 파일의 `desktopExcludedCommandPrefixes`는 `extensions.` 및 관련 workbench 확장 명령을 걸러 낸다. 이 조사 범위에는 IntelliJ 구조의 Settings 대화창과 대체 Plugins 관리 화면이 없다. 첫 실행의 Import Settings 화면과 일반 Settings는 별개 판정이다.

| 관문 | 구현·시험 요구 |
| --- | --- |
| 진입 | 상단 설정 아이콘, `File > Settings`, `Ctrl+Alt+S`, 첫 실행에서 나중에 Settings로 이동하는 경로가 같은 설정 창으로 이어진다. |
| 활성 조건 | 프로젝트 없음/열림, 신뢰/제한 상태, 플러그인 설치/비활성 상태에 따른 노드와 설명을 구분한다. |
| 화면/팝업 | 왼쪽 계층·검색·프로젝트 설정 표시, Plugins의 목록/상세/버전/출처, 로컬 파일·저장소 추가, 재시작 안내를 기록한다. |
| 입력/취소 | 값 변경 후 Apply는 창 유지, OK는 적용 후 닫기, Cancel은 미적용 변경 폐기. 플러그인 설치 취소·비활성화도 따로 시험한다. |
| 오류 | 저장 실패, 플러그인 호환성/다운로드/저장소 인증 실패를 입력 위치와 해결 동선에서 보여 준다. |
| 성공 | 프로젝트·전역 설정이 실제 화면/키맵/기능에 반영되고 설치·활성 플러그인의 명령이 나타난다. |
| 재시작 | 변경한 설정·플러그인 상태와 재시작이 필요한 변경만 재시작 뒤 활성화되는지 확인한다. |

## 2. IntelliJ Find Usages 팝업과 Find 도구창

[공식 Search for usages](https://www.jetbrains.com/help/idea/2026.3/find-highlight-usages.html)는 `Alt+F7` Find 창, `Ctrl+Alt+F7` 빠른 팝업, `Ctrl+Alt+Shift+F7` 범위 옵션, 현재 파일 하이라이트, 그룹·Preview·최근 검색을 구분한다. [Find 도구창 참조](https://www.jetbrains.com/help/idea/2026.3/find-tool-window.html)는 Rerun/Pin/Group/이전·다음/결과 탭 동작을 적는다. `S`: `src/java/usage-vscode.js`의 `choose()`는 먼저 Scope Quick Pick, 이어 결과 Quick Pick을 열고 선택 결과 파일로 이동한다. `desktop/keyboard-defaults.cjs`에는 `Alt+F7`과 `Ctrl+Alt+F7`가 서로 다른 명령으로 등록돼 있다. 이 경로에 지속되는 Find 결과 탭·그룹·미리보기는 없다. 검색 백엔드 존재와 원본 창 흐름은 다른 판정이다.

| 관문 | 구현·시험 요구 |
| --- | --- |
| 진입 | Java 메서드·필드·클래스에서 우클릭, `Alt+F7`, `Ctrl+Alt+F7`, `Ctrl+Alt+Shift+F7`, Project 창 항목을 각각 실행한다. |
| 활성 조건 | 인덱싱 전후, 소스/라이브러리, 오버로드·상속·Spring 간접 참조, 미해결 기호를 구분한다. |
| 화면/팝업 | 빠른 팝업의 범위·개수, Find 창의 결과 트리·그룹·Preview·Pin/Rerun/옵션 위치를 기록한다. |
| 입력/취소 | 검색 범위 변경·재실행, 결과 펼침/접기, 결과 탭 닫기·핀, Esc·검색 취소를 시험한다. |
| 오류 | 참조 0건, 분석 미준비, 삭제·변경된 대상의 재시도 안내와 기존 결과 보존을 확인한다. |
| 성공 | 선택한 호출 위치로 이동하고 원본 코드 미리보기·최근 검색 재열기가 작동한다. |
| 재시작 | 검색 탭·최근 검색·그룹 설정·Pin의 보존 정책을 원본과 대조한다. |

## 3. IntelliJ Refactor Preview와 최종 확인

[공식 Rename](https://www.jetbrains.com/help/idea/2026.3/rename-refactorings.html)과 [Change Signature](https://www.jetbrains.com/help/idea/2026.3/change-signature.html)는 `Shift+F6`/`Ctrl+F6` 후 옵션 대화창, **Preview** 선택, Find 도구창의 Refactoring Preview 탭에서 변경 대상 검토·제외, 마지막 Do Refactor를 제공한다. `S`: `src/java/refactoring.js`는 JDT 편집을 검증하고 파일별 `vscode.diff` 탭을 연 다음 모달 `Apply Refactoring`을 묻는다. `src/java/change-signature.js`는 변경 종류 Quick Pick과 JSON 입력을 거쳐 이 검토를 사용한다. 소스 변경 안전장치는 있지만 원본처럼 한 Refactoring Preview 결과 트리에서 여러 사용처를 선택·제외·일괄 확정하는 화면이 이 경로에 없다.

| 관문 | 구현·시험 요구 |
| --- | --- |
| 진입 | 선언/호출/Project 항목의 Rename, Change Signature, Safe Delete에서 메뉴·키·상황 메뉴를 비교한다. |
| 활성 조건 | 지역·public 메서드, 인터페이스/상속, Spring 참조, 읽기 전용·외부 라이브러리와 미해결 기호를 구분한다. |
| 화면/팝업 | 옵션 대화창의 Preview/Refactor, Find 창 Refactoring Preview 목록, 파일별 diff, 제외/포함 및 Do Refactor 위치를 기록한다. |
| 입력/취소 | 이름·서명·범위 옵션 수정, Preview만 열고 취소, 특정 사용처 제외 후 적용을 별도로 시험한다. |
| 오류 | 충돌·컴파일 위험·소스가 검토 중 변경됨·외부 계약 위험을 사용처별로 보여 주고 적용을 막는다. |
| 성공 | 선택된 파일/사용처만 수정되고 에디터·프로젝트 트리·undo·다시 분석 결과에 반영된다. |
| 재시작 | 디스크에 저장된 변경과 미저장 편집, 최근 옵션의 유지 범위를 비교한다. |

## 4. DataGrip SQL Query Console 생명주기

[공식 Query consoles](https://www.jetbrains.com/help/datagrip/2026.3/query-consoles.html)는 데이터 소스를 만들 때 기본 콘솔이 생성돼 연결되고, Files `Alt+4`의 Scratches and Consoles > Database Consoles에 보이며, Explorer의 `F4`로 기본 콘솔을 연다고 설명한다. 추가 콘솔의 File/New·Explorer New·`Ctrl+Shift+Q`, 콘솔 복제/이름 변경/삭제, 오른쪽 스키마 선택, 콘솔별 세션이 구별된다. `S`: `src/db/datagrip-files-vscode.js`의 Database Consoles 하위 항목은 현재 `database.profileSessionList()`에서 만들고 New Query Console은 먼저 저장된 데이터 소스 Quick Pick을 연다. `src/database-workbench.js`의 독립 콘솔은 `openProfileConsole()`에서 세션과 가상 에디터를 함께 연다. 이 경로에는 저장 시 기본 콘솔을 만들고 재시작 후 파일처럼 열어 두는 흐름이 확인되지 않는다.

| 관문 | 구현·시험 요구 |
| --- | --- |
| 진입 | 데이터 소스 생성 직후, Explorer `F4`/New Query Console, File > New, `Ctrl+Shift+Q`, Files Database Consoles에서 같은 소스를 연다. |
| 활성 조건 | 소스만 저장/연결 중/연결 실패, 다중 스키마, 두 콘솔, 다른 프로젝트와 창을 비교한다. |
| 화면/팝업 | 콘솔 탭의 소스·스키마·세션·Tx·실행 버튼, 기본/추가 콘솔 표시, Rename/Duplicate/Move/Delete 메뉴를 기록한다. |
| 입력/취소 | SQL 작성·선택/커서 실행, 스키마·세션 전환, 복제·이름 변경 취소, 파일 닫기·재열기를 시험한다. |
| 오류 | 소스 삭제·접속 실패·실행 취소·미확정 트랜잭션 후 콘솔 원문과 재연결 안내를 확인한다. |
| 성공 | `Ctrl+Enter`가 선택/현재 문장을 실행하고 해당 콘솔의 Output/Result와 Files·Services 세션에 연결된다. |
| 재시작 | 콘솔 SQL·이름·기본/추가 목록·스키마 지정이 어떻게 복원되고 연결은 언제 다시 열리는지 비교한다. |

## 5. DataGrip 그리드 편집·트랜잭션 도구막대

[공식 Data editor](https://www.jetbrains.com/help/datagrip/2026.3/data-editor-and-viewer.html)와 [Submit changes](https://www.jetbrains.com/help/datagrip/2026.3/submitting-and-reverting-changes.html)는 셀 `Enter`, 선택 영역의 Revert Selected `Ctrl+Alt+Z`, Preview Pending Changes의 **DML Preview 팝업**, Submit `Ctrl+Enter`, Tx Auto/Manual, Manual의 Submit and Commit `Ctrl+Alt+Shift+Enter`와 Rollback을 구분한다. 동시 수정 충돌 때 세 방향 병합도 설명한다. `S`: `src/results.js` 웹뷰에는 Enable Editing, Review SQL, Apply Reviewed Changes, Commit/Roll Back과 inline `review-panel`이 있다. `src/table-editor.js`는 소스 검토·적용·커밋 분리와 stale 상태 방어를 갖지만 이 화면의 버튼 배치·DML Preview 팝업·Tx 드롭다운/범위별 Revert Selected·세 방향 병합은 조사한 경로에서 원본과 다르거나 확인되지 않았다. MySQL·MariaDB의 이전 단일 테이블 시험을 다른 엔진의 그리드 동등성으로 확대하지 않는다.

| 관문 | 구현·시험 요구 |
| --- | --- |
| 진입 | Explorer 테이블 더블클릭/`F4`, SELECT Result 탭에서 셀 Enter·더블클릭, toolbar의 Preview/Submit/Tx를 비교한다. |
| 활성 조건 | PK 있는/없는 테이블, read-only 소스, JOIN 결과, Tx Auto/Manual, 같은 행을 외부에서 변경한 상태를 구분한다. |
| 화면/팝업 | 셀·행 편집, Revert Selected, DML Preview, Tx와 격리 수준, Submit/Submit and Commit/Rollback의 위치·활성화를 기록한다. |
| 입력/취소 | 셀 편집 Esc, 일부 셀만 되돌리기, DML Preview 취소, Submit과 Commit을 나눠 실행한다. |
| 오류 | 타입/제약 오류·연결 끊김·동시 수정 충돌의 서버/로컬 값과 세 방향 병합·재시도 동선을 확인한다. |
| 성공 | Auto는 Submit 후, Manual은 Submit and Commit 후 다른 세션에서 읽혀야 하며 그리드 상태가 새 값으로 갱신된다. |
| 재시작 | 미제출 로컬 변경·미커밋 트랜잭션의 경고/복구 정책과 데이터 소스 Tx 설정 보존을 비교한다. |

## 판정과 이어 할 일

이번 문서는 기능 수를 새로 추가한 결과가 아니다. 기존 기능표의 큰 행을 사용자가 실제로 누르는 **5개 화면/35개 관문**으로 구체화했다. [앞선 감사](p0-screen-contracts-provider-audit-20261202.md)의 5개까지 합하면 이제 **10개 P0 화면/70개 관문**이 새 수용 기준을 갖고, 원본·Rocketbrain 설치본을 한 쌍으로 끝까지 재생한 관문은 0개다. 소스 구현은 각각 부분적으로 존재한다.

먼저 Settings/Plugins의 도달 가능성을 복구하고, Find Usages 결과 창과 Refactor Preview를 기존 분석 백엔드에 연결한다. DataGrip은 콘솔의 기본/추가 파일 수명과 세션을 먼저 정리한 뒤, 그리드의 DML Preview·Tx·충돌 복구 화면을 원본 배치에 맞춘다. 실제 원본 조작과 설치본 검증은 잠금 해제 후 Craft Anything CLI로 대상 PID·설치 경로를 확인하고 같은 조건에서 수행한다. 원본 구현 코드나 바이너리는 요구사항 근거로 읽지 않는다.
