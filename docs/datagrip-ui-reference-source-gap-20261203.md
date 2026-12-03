# DataGrip 2026.3 UI Reference와 Rocketbrain 화면 경로 감사

2026-12-03 기준. [공식 주제 분류](datagrip-official-topic-census-20261202.json)의 557개 문서는 이미 본문 판정이 있다. 이 감사는 그중 HTML의 `UI Reference` 경로에 속한 **141페이지**를 화면 단위로 펼쳤다. [표 행 원장](datagrip-ui-reference-controls-20261203.json)은 공식 HTML 557개의 SHA-256을 기존 분류 원장과 대조해 만든다. 141페이지의 표 첫 열에는 **1,462행**이 있다. 표 행에는 설명·조건·아이콘도 섞이므로 이를 기능 수, 구현률 분모, 설치본 관찰 수로 쓰지 않는다. 원본 이미지와 도움말 설명문은 복사하지 않았다. 제목 경로를 바탕으로 한 임시 분류는 설정 77·대화창 19·도구창 15·기타 30페이지이며, 기존 본문 판정은 기존 기능 행 55·기존 gap 31·새 독립 흐름 25·조건부 설정/공급자/플러그인 22·설명 전용 8페이지다.

원본 DataGrip 설치본과 Rocketbrain 설치본의 동일 조건 조작은 **이 감사에서 0건**이다. 아래 `문서`는 공식 2026.3 페이지 본문, `소스`는 현재 0.40.0 작업 트리의 화면 구성만 뜻한다. 실제 표시·입력·취소·오류·성공·재시작 결과는 별도 설치본 증거가 필요하다.

후속 [원본 중앙 테이블 데이터 편집기 관찰](datagrip-central-data-editor-original-ui-observation-20261203.md)은 소유 시험 테이블의 단일 클릭·F4·닫기·더블클릭·Alt+8 뒤 탭, 도구막대, 하단 Database Output의 실제 위치를 기록했다. 이전 일회용 MySQL 서버가 종료되어 행 데이터와 편집·커밋은 관찰되지 않았고 Rocketbrain 설치본과의 동일 조건 비교도 수행하지 않았다.

## 우선 화면의 위치와 누락

| 공식 UI Reference 화면 | 문서 표 행 | 현재 Rocketbrain 소스에서 확인한 같은 위치 | 정적 판정 |
| --- | ---: | --- | --- |
| [Settings](https://www.jetbrains.com/help/datagrip/2026.3/settings-preferences-dialog.html) | 0 | `desktop/workbench/rocketbrainTitlebar.ts`의 `openSettingsDialog`가 검색·트리·Apply/OK/Cancel을 제공한다. 대상은 User/Workspace다. | 공통 셸 일부. DataGrip 전용 범주·프로젝트 설정 표시와 각 하위 화면 결과는 미확인. |
| [Appearance](https://www.jetbrains.com/help/datagrip/2026.3/settings-appearance.html) | 27 | `settingsPages`의 `Appearance & Behavior > Appearance`에는 `window.zoomLevel` 한 필드만 있다. View 메뉴에는 별도 도구창·상태바 토글이 있다. | 문서의 테마·메인 메뉴 세 위치·Compact·도구창 막대/이름·크기 기억·토글 팝업 유지 등을 이 Settings 페이지에서 조작하는 경로가 없다. View 명령의 존재는 Settings 위치의 적용/취소 흐름을 채우지 않는다. |
| [Editor > General > Appearance](https://www.jetbrains.com/help/datagrip/2026.3/settings-editor-appearance.html) | 17 | `settingsPages`에는 `Editor > General`의 글꼴 크기·Soft wrap만 있고 Appearance 하위 페이지는 없다. | 줄 번호·캐럿·공백·메서드 구분선 등 문서 컨트롤과 대응하는 설정 페이지 경로 누락. |
| [Editor > General > Editor Tabs](https://www.jetbrains.com/help/datagrip/2026.3/settings-editor-tabs.html) | 17 | `editor-tabs` ID가 `Editor > Code Style`에 놓이고 tab size·insert spaces·format on save를 표시한다. | 원본 탭 페이지 경로와 내용 불일치. 탭 위치·여러 줄·고정·미리보기·닫기 정책 및 DB 개체 제목 표시를 같은 위치에서 편집할 수 없다. |
| [Database > Data Editor and Viewer](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html) | 34 | `settingsPages`의 Database 하위에는 Query Execution과 SQL Formatting만 있다. 결과 그리드에는 별도 페이지 크기·필터·정렬 컨트롤이 있다. | 문서상 전체 데이터 편집기 설정 페이지 부재. 개별 그리드 조작과 새 결과의 기본값·Apply/Cancel·재시작 보존은 서로 다른 계약이다. |
| [Keymap](https://www.jetbrains.com/help/datagrip/2026.3/settings-keymap.html) | 13 | 공통 Settings 페이지 목록에 없다. 키 입력 목록과 VS Code 키 바인딩 경로는 별도다. | 기본 키맵 복제·검색·키/마우스 지정·충돌 표시·Restore/Delete 화면 흐름 부재. 키 자체의 연결률과 분리해 판정한다. |
| [Menus and Toolbars](https://www.jetbrains.com/help/datagrip/2026.3/menus-and-toolbars-appearance-settings.html) | 6 | 공통 Settings 페이지 목록에 없다. View의 도구창 토글과 상단 바 순서 변경은 별도 구현이다. | Add/Remove/Edit Icon/Move Up/Down/Restore Actions와 하위 대화상자 경로 부재. |
| [Advanced Settings](https://www.jetbrains.com/help/datagrip/2026.3/advanced-settings.html) | 138 | 공통 Settings 페이지 목록에 없다. | 페이지 자체가 없으며 문서의 DB·편집기·실행 항목과 플러그인/환경 조건 항목을 항목별로 분리해야 한다. 138행을 기본 설치 필수 컨트롤로 일괄 판정할 수 없다. |

위 여덟 페이지는 **252개 문서 표 행**을 담는다. Settings 셸 페이지는 표 행이 없지만 검색·트리·적용 버튼을 별도로 검수해야 한다. Keymap의 아이콘만 있는 행은 공식 HTML의 `alt` 문구를 라벨로 기록했다. 전체 1,462행 중 첫 열에서 이름을 얻지 못한 39행과 설명 문장이 길어 라벨을 복사하지 않은 1행은 해당 페이지·표·행 위치와 상태만 남겼다. 임의의 기능명을 붙이지 않았다.

## 설치본에서 확정할 계약

1. 연결 없는 `default` 프로젝트에서 `File > Settings`와 `Ctrl+Alt+S`, `View > Appearance`를 열어 트리 경로·검색·선택 상태·창 크기를 기록한다. 같은 화면을 Rocketbrain **최종 설치본**에서 직접 연다.
2. Appearance의 메인 메뉴 배치·Compact·도구창 막대, Editor Tabs의 위치·미리보기·DB 개체 제목을 한 항목씩 바꾸고 **Cancel → Apply → OK → 창 재시작** 후 결과를 비교한다. 사용 가능한 조건의 메뉴만 계산한다.
3. 일회용 MySQL/MariaDB 결과 그리드에서 Database > Data Editor and Viewer의 페이지 크기·정렬·Submit 즉시·필터·페이지네이션 위치를 변경해 기존 결과와 새 결과에 적용되는 범위를 구분한다.
4. Keymap에서 기본 스킴 복제·키/마우스 할당·충돌·복원을, Menus and Toolbars에서 한 행동의 추가·이동·제거·복원을 시험한다. 각 하위 팝업의 입력, Escape/Cancel, 재시작 보존을 기록한다.
5. Advanced Settings는 문서의 조건부 범위를 먼저 분류한다. 실제 설치본에서 보이는 Java/DB/플러그인/OS 항목만 해당 조건으로 재생한다.

기존 [요구사항 전수 원장](requirements-coverage-ledger-20261202.md)의 DG-095·096, DG-059·067·068과 메뉴 사용자 정의 작업군은 이 상세 화면 감사에 연결된다. 1,462행을 기존 216개 기능·181개 작업군·30개 P0 화면 계약에 더하지 않는다. 새 독립 기능을 자동으로 1,462개 만들지 않는다. 다음 원장 갱신에서는 페이지와 표 행을 각 기존 ID의 **하위 검수 단위**로 연결하고, 원본/현재/동일 조건 관찰을 각각 별도 증거로 추가한다.

## 재생성

```powershell
node scripts/build-datagrip-ui-reference-controls.mjs --cache 'D:\Workspace\Rocketbrain-Reference-Audit-20261202\dg-pages' --check
```

이 검사는 로컬 공식 페이지 HTML·해시와 141페이지/1,462행 구조를 재확인한다. 원본 앱 입력이나 Rocketbrain 설치본 검증을 수행하지 않는다.
