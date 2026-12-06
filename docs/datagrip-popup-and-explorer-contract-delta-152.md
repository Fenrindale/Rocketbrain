# DataGrip 2026.3 팝업·탐색기 세부 계약 제안

2026-12-06. 공개된 DataGrip **2026.3 도움말 본문**과 현재 Rocketbrain 요구사항·소스 진입점을 대조했다. 이 문서는 원본 앱을 조작한 관찰 기록이 아니다. Windows 잠금 해제 통지 전이라 원본·Rocketbrain 설치본 화면 입력은 모두 **0건**이다. 아래 ID는 세부 요구사항 **제안**이며 기존 216행, 정식 P0 46화면·322관문, 400개 선정 키맵의 완료 수에 더하지 않는다.

## 기존 계약에 붙일 세부 분기

| 제안 ID | 연결할 기존 계약 | 공식 문서에서 분리된 동작·결과 | 원본·설치본에서 같은 입력으로 확인할 것 |
| --- | --- | --- | --- |
| DG-POP-152-01 | `DG-SCREEN-111-SEARCH-EVERYWHERE`, `DG-REQ-CAND-113-SEARCH-EVERYWHERE` | `Navigate > Search Everywhere` 또는 Shift 두 번으로 최근 파일 목록을 열고, 다시 Shift 두 번 또는 Alt+N으로 비프로젝트 항목 포함을 전환한다. Tab은 검색 범주를 바꾸고 Ctrl+Down/Up은 `more...` 결과 끝/처음으로 이동한다. [공식 검색 설명](https://www.jetbrains.com/help/datagrip/2026.3/search-in-ide.html) | SQL 편집기·Explorer에서 동일 팝업 진입, 두 번째 Shift의 체크 상태, 선택·검색어·포커스 보존, Esc 취소 후 원래 포커스. |
| DG-POP-152-02 | `DG-SCREEN-111-SEARCH-EVERYWHERE` | Database 결과는 데이터 소스 범위·개체 종류 필터와 `/tables <이름>`을 사용한다. 선택 결과의 Ctrl+B·F4·Ctrl+F6·Alt+F1·Ctrl+Q·Ctrl+Alt+G가 각각 DDL·소스/데이터·수정·선택 위치·문서·SQL 생성으로 갈라진다. Actions 탭에서는 Find 도구창 전송 버튼이 비활성이다. [공식 검색 설명](https://www.jetbrains.com/help/datagrip/2026.3/search-in-ide.html) | 미연결/다중 소스/현재 콘솔/Explorer 선택별 범위, 각 키의 목적지·팝업·취소, 필터 변경 후 같은 결과의 선택 갱신과 재열기 상태. 공식 본문의 데이터베이스 바로가기 `⌘ O` 표기는 Windows 입력으로 추정하지 말고 원본 Keymap에서 따로 확인. |
| DG-POP-152-03 | `DG-SCREEN-111-SEARCH-EVERYWHERE`, `P0-SCREEN-020` | 검색 입력 `/`은 설정 그룹을, `/plugins`는 플러그인 목록과 켜기/끄기를 연다. Text 탭과 All 하단 텍스트 결과는 Advanced Settings에서 끌 수 있다. [공식 검색 설명](https://www.jetbrains.com/help/datagrip/2026.3/search-in-ide.html) | 설정·플러그인 결과의 진입과 취소, 활성화 전 확인 흐름, Text 결과 설정 Apply/Cancel 및 재시작 뒤 범위. `P0-SCREEN-020` 설정 화면만으로 검색 팝업의 위치·결과를 수락하지 않음. |
| DG-POP-152-04 | `DG-SCREEN-111-SQL-CODE-INFO`, `P0-SCREEN-009` | SQL 식별자 Ctrl+Shift+I는 Quick Definition 팝업을 연다. 내부 F4는 소스를 열며 팝업을 닫고, Ctrl+Enter는 소스를 열며 팝업을 유지한다. Alt+Shift+Left/Right는 팝업 안에서 방문한 정의 화면을 이동한다. 옵션 메뉴에는 Find 도구창 전송도 있다. [공식 정의 설명](https://www.jetbrains.com/help/datagrip/2026.3/viewing-definition.html) | 같은 SQL 식별자에서 네 키를 각각 입력해 팝업 유지·닫힘, 에디터 위치, 포커스, 뒤로 가기, 미해결·오래된 정의 결과를 별개로 기록. |
| DG-POP-152-05 | `DG-SCREEN-111-SQL-CODE-INFO`, `P0-SCREEN-014` | Ctrl+Q/호버 문서는 팝업으로 시작하고 Ctrl+Q를 한 번 더 누르면 Documentation 도구창으로 이동한다. 설정은 호버 표시와 팝업 우선 여부를 바꾸며, 도구창 문서 탭은 고정할 수 있다. Explorer 선택 개체도 Ctrl+Q로 기본 정보를 볼 수 있다. [공식 코드 정보](https://www.jetbrains.com/help/datagrip/2026.3/viewing-reference-information.html) · [공식 탐색기](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) | SQL·Explorer 각각에서 팝업 앵커, 반복 키의 도구창 전환, Esc·고정·설정 취소/적용·재시작을 비교. 같은 `Ctrl+Q`라도 포커스별 명령 소유권을 분리. |
| DG-POP-152-06 | `P0-SCREEN-014`, `KX-D-014`~`016` | 데이터 소스/폴더 F6는 폴더가 없을 때 New Folder 대화창, 있을 때 Move to Folder 팝업으로 갈라진다. `/`를 넣은 새 폴더 이름은 중첩 폴더를 만들며 Ctrl+Z로 이동을 되돌린다. Alt+Shift+Up/Down은 순서를 바꾼다. [공식 데이터 소스](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html) · [공식 탐색기](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) | 빈/기존 폴더, 중첩 이름, 여러 데이터 소스, 취소·Undo·재시작에서 트리 위치·선택·폴더 저장을 확인. |
| DG-POP-152-07 | `P0-SCREEN-014`, `P0-SCREEN-030`, `KX-D-017/018` | Explorer `New`는 선택 노드에 따라 데이터 소스·역할·DB·스키마·콘솔·테이블·열·인덱스·PK/FK 목록이 달라진다. 소스 Ctrl+C는 연결 설정 XML을 복사하고, Ctrl+D는 Data Sources and Drivers에서 복제 설정을 검토한다. Delete는 선택이 데이터 소스면 **Remove Data Source**, DB 개체면 **Drop** 분기다. [공식 탐색기](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) · [공식 데이터 소스](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html) | 빈/미연결/읽기 전용/연결된 노드별 메뉴 활성·하위 위치·확인 대화창·취소·오류 후 기존 데이터 유지. 복제 비밀번호와 클립보드 자격 증명은 화면 증거에 기록하지 않음. |
| DG-POP-152-08 | `P0-SCREEN-014`, `DG-003` | View Options의 Filter 목록은 **선택한 DB에 따라** 달라지고, 일부 개체를 숨기면 필터 아이콘에 표시가 생긴다. 체크 후 Explorer의 빈 곳을 클릭해 선택을 확정한다. 그룹·정렬·All Namespaces·Query Files·Node Details 항목은 다른 트리 결과를 만든다. [공식 탐색기](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) | 동일 소스에서 노드 종류·필터 메뉴와 아이콘·트리 변화를 짝지어 기록하고, 클릭 밖으로 확정·취소/재열기·재시작·소스 전환 결과를 분리. 공급자별 미지원 항목은 실제 원본에서 비활성/부재 여부 확인. |

## 중복 처리와 소스 판정 경계

- `P0-SCREEN-014`는 Explorer `New`/View Options/폴더/문맥 메뉴를 이미 포괄한다. DG-POP-152-06~08은 그 화면의 **분기·결과 조건**이며 새 P0 화면 수로 세지 않는다. `DG-SCREEN-111-SEARCH-EVERYWHERE`와 `DG-SCREEN-111-SQL-CODE-INFO`는 기존 정식 P0 밖의 **2개 제안 화면·14관문** 그대로다.
- 결과 그리드의 2026.3 `Manage Columns`(Ctrl+F12·툴바·헤더), 열 고정·폭 조정, Result `SQL` 팝업·`Open in Editor Tab`은 이미 [기능 재조사](datagrip-functional-inventory-20261202.md), [소스 상태](desktop-01210-source-status-20261205.md), [결과 탭 계약](datagrip-output-editor-tab-gap-130.md)과 `P0-SCREEN-004/010`에 연결되어 있다. [공식 2026.3 새 기능](https://www.jetbrains.com/datagrip/whatsnew/)을 새 독립 요구사항으로 중복 집계하지 않는다. 이들의 **설치본 배치·상황 메뉴·키 수락은 여전히 0건**이다.
- Rocketbrain에는 Search Everywhere, SQL Quick Definition, View Options, Explorer 개체 명령, 결과 그리드 팝업의 소스 진입점이 있다(`src/navigation.js`, `src/db/sql-quick-definition-vscode.js`, `src/db/schema-catalog-vscode.js`, `src/db/database-explorer-actions-vscode.js`, `src/ui/results.js`). 소스 경로 존재만으로 위 분기 또는 원본과 같은 팝업을 구현·검증했다고 판정하지 않는다.

## 설치본 대조 순서

1. 동일한 SQL 파일·MySQL/MariaDB 소스·Explorer 노드 선택을 원본과 Rocketbrain에 준비한다. 창 크기·모드·포커스를 기록하고 Search Everywhere, Quick Definition/Documentation, Explorer View Options와 New·Move·Remove/Drop을 각각 연다.
2. 각 분기에서 **진입, 활성 조건, 팝업 위치/제어 순서, 입력·취소, 오류, 성공 결과, 재열기·재시작**을 별도 행으로 기록한다. 후보 화면 14관문과 정식 P0 관문의 원본/설치본 증거를 혼용하지 않는다.
3. 원본 입력을 확인한 후에만 Rocketbrain 구현 차이를 판정하고 키맵 후보를 승격한다. Windows `Settings > Keymap`에서 실제 할당과 포커스 문맥을 확인하기 전에는 공식 도움말의 플랫폼 혼합 표기를 Windows 기본 키로 확정하지 않는다.
