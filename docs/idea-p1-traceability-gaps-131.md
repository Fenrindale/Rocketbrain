# IntelliJ IDEA P0 외 요구사항 연결 감사 (2026-12-06)

## 범위와 판정

공식 IntelliJ IDEA 2026.3 본문 검토·digest 기록 1,275개를 바탕으로 만든 후속 요구사항 후보와 설정 컨트롤 원장을 기존 216개 기능 주제, 184개 추가 워크플로, 46개 P0 화면 계약과 대조했다. [기계 판독 원장](idea-p1-traceability-gaps-131.json)은 IDEA가 포함된 **중복 제거 후보 103개**(IDEA 전용 92개, DataGrip과 공유 11개), 설정 페이지 4개의 **개별 컨트롤 226개**를 기록한다. 후보 ID는 동결된 수용 원장에 없으며, 103개에는 수락된 IDEA 전용 화면 계약이 없다. 이 뜻은 연결된 기존 `IDEA-*` 상위 요구사항의 구현을 부정하지 않는다. 이미 이름이 붙은 gap 별칭도 4개 있다.

103개 중 21개만 `src/`, `desktop/`, `package.json`의 Rocketbrain 소유 런타임 소스에서 표식으로 추가 확인했다. **12개에서는 해당 기능의 전용 표식을 찾지 못했고, 9개에서는 범위가 있는 진입점을 찾았다. 나머지 82개는 소스 경로를 판정하지 않았다.** 표식 부재는 기능 부재 증명이 아니다. Code OSS 상위 기능, 다른 이름의 소스 경로, 플러그인 경로는 이 검색으로 배제할 수 없다. 9개 진입점도 원본과 같은 입력·상태·결과를 검증한 것은 아니다.

설정 226행은 모두 `page-context-only`이며 그중 [우선 25행의 개별 7관문 수용 계약](idea-priority-control-acceptance-132.json)을 작성했다. 나머지 201행에는 개별 계약이 없다. 원본·Rocketbrain 설치본의 같은 입력 쌍은 여전히 0개다. 2026-12-03 격리 IntelliJ 관찰에서는 Appearance, Keymap, Editor Appearance 화면의 **일부**와 Main menu 위치 전환의 일부 단계를 봤다. 당시 원시 캡처 일부는 현재 재열 수 없고, 이 기록을 226개 옵션의 동작 확인으로 확장하지 않는다. 후보별 원본 설치본 동작과 Rocketbrain 설치본 동작은 이 감사에서 알 수 없다. [설정 관찰](idea-settings-cli-observation-20261203.md), [View·Settings 후속 관찰](idea-view-settings-cli-followup-20261203.md)에 시험 범위가 있다.

## 먼저 수용 계약을 만들 흐름

| 후보 | 공식 문서에서 확인한 진입·결과 | 현재 연결 판단 |
| --- | --- | --- |
| `IDEA-CAND-109-001` 프로젝트 템플릿 | File > New Projects Setup > Save Project as Template; New Project에서 재사용·관리. [공식 문서 기록](idea-official-body-review-addendum-109.json) | [프로젝트 전체 저장·재사용·삭제의 제한된 소스 경로](idea-project-templates-source-132.md)가 있다. 모듈만 저장·placeholder 치환과 설치본 대조는 남았다. |
| `IDEA-CAND-109-003` Javadoc | 선언에서 `/**` + Enter, 문서 컨텍스트 동작, Tools > Generate Javadoc; 렌더링·출력. [공식 문서 기록](idea-official-body-review-addendum-109.json) | [Alt+Enter의 Add Javadoc](idea-javadoc-source-133.md)에는 제한된 소스 경로가 있다. 주석 자동 완성·렌더링·Tools 생성 UI는 별도 미구현 범위다. |
| `IDEA-CAND-110-001` 메뉴·툴바 편집 | Settings > Appearance & Behavior > Menus and Toolbars에서 항목 배치 변경. [공식 문서 기록](idea-official-body-review-addendum-110.json) | `desktop/workbench/rocketbrainTitlebar.ts`에 설정 페이지·렌더 경로 있음. 변경·복원 결과의 수용 계약 없음. |
| `IDEA-CAND-110-003` 파일 중첩 | Project 탐색기의 파일 중첩 규칙과 표시 결과. [공식 문서 기록](idea-official-body-review-addendum-110.json) | [Project Options의 File Nesting 대화상자와 트리 묶음](idea-file-nesting-source-133.md)에 제한된 소스 경로가 있다. 원본 기본 규칙·팝업 배치는 미검증이다. |
| `IDEA-CAND-115-001` 보기 모드 | View > Appearance 또는 Quick Switch Scheme에서 Full Screen·Distraction-free·Presentation·Zen·Compact 전환·복원. [공식 문서 기록](idea-official-body-review-addendum-115.json) | `desktop/workbench/rocketbrainTitlebar.ts`에 모드 경로 있음. 모든 진입·복원 조건의 계약 없음. |
| `IDEA-CAND-115-005` Run Anything | Ctrl 두 번, 실행 구성·명령·프로젝트·HTTP 요청 선택과 상황별 실행. [공식 문서 기록](idea-official-body-review-addendum-115.json) | `src/java/run-anything.js`, `src/java/workbench.js`에 범위 있는 경로 있음. 세부 입력별 설치본 수용 계약 없음. |
| `IDEA-CAND-115-007` 편집기 매크로 | Edit > Macros에서 녹화·저장·재생·단축키 지정. [공식 문서 기록](idea-official-body-review-addendum-115.json) | 전용 소스 표식 없음. Keymap의 `Macros` 분류 문자열은 매크로 기능 경로가 아니다. |
| `IDEA-CAND-116-002` 경로 변수 | Settings > Appearance & Behavior > Path Variables; `$name$` 치환과 미해결 변수 알림. [공식 문서 기록](idea-official-body-review-addendum-116.json) | 전용 소스 표식 없음. HTTP URL의 미해결 변수 오류와는 별개. |
| `IDEA-CAND-116-004` 외부 도구 | Settings > Tools > External Tools; 로컬·SSH 명령, 매크로, 메뉴·단축키·Before launch. [공식 문서 기록](idea-official-body-review-addendum-116.json) | 기존 `IDEA-GAP-EXTERNAL-TOOLS-001` 별칭. Keymap 분류 외 전용 설정·실행 경로 표식 없음. |
| `IDEA-CAND-116-010` File Watchers | 선택 플러그인 설치 뒤 Settings > Tools > File Watchers, 저장/변경 시 실행·오류 표시. [공식 문서 기록](idea-official-body-review-addendum-116.json) | 기존 `IDEA-GAP-FILE-WATCHERS-001` 별칭. 전용 소스 표식 없음. 플러그인 조건부 요구사항. |
| `IDEA-CAND-123-005` 메시지 목적지 탐색 | 메시지 목적지 자동완성·Ctrl+클릭·수신자 gutter 사용처. [공식 문서 기록](idea-official-body-review-addendum-123.json) | 전용 소스 표식 없음. Java 일반 정의 이동과 별도 시나리오. |
| `IDEA-CAND-128-001` Spring 예약 메서드 | 예약 메서드 수동 실행·디버깅. [공식 문서 기록](idea-official-body-review-addendum-128.json) | 전용 소스 표식 없음. |
| `IDEA-CAND-129-001` Thymeleaf | 템플릿↔컨트롤러 이동과 미리보기. [공식 문서 기록](idea-official-body-review-addendum-129.json) | 전용 소스 표식 없음. |

데이터베이스 전용 기능이나 별도 플러그인 설치가 필요한 후보는 원장의 `documented.entry`와 `priority`를 확인하고 적용 범위를 정해야 한다. 예를 들어 `IDEA-CAND-131-004`는 기본 Git clone·프로젝트 열기가 아니라 **Multi-Project Workspace 플러그인**의 새 Workspace·추가·분리 흐름이다. [공식 문서 기록](idea-official-body-review-addendum-131.json)을 기존 P0의 일반 import/clone과 합치지 않는다.

## 설치본 입력 관찰이 남은 설정 예시

| 컨트롤 행 | 필요할 관찰 |
| --- | --- |
| `IDEA-UI-757:L34` Compact mode | 설정에서 켜고 끈 뒤 밀도와 재시작 보존. |
| `IDEA-UI-757:L61` Show tool window bars | View·Settings 진입, 바 표시·숨김 및 도구창 조작. |
| `IDEA-UI-757:L63` Widescreen tool window layout | 도구창 배치 변경·복원. |
| `IDEA-UI-835:L24` Tab placement | 위치 선택과 편집기 탭 배치 결과. |
| `IDEA-UI-835:L26` Show pinned tabs in a separate row | 핀 고정·해제 후 행 배치. |
| `IDEA-UI-755:L190` Inactive split pane reuse | 파일 이동 시 기존 비활성 분할 창 탭 선택. |
| `IDEA-UI-755:L193` Double-click tab to hide/restore tool windows | 탭 더블클릭 입력과 도구창 상태 복원. |

행 ID·공식 URL·본문 SHA·관련 상위 요구사항은 JSON에 있다. 위 표는 원본의 실제 결과를 새로 관찰했다는 뜻이 아니다. 일부 행의 개별 계약은 작성했지만, 모든 행의 원본·Rocketbrain 설치본 입력 결과는 아직 관찰해야 한다.

## 수치 해석

`docs/feature-status.json`의 `ideaOfficialTopicDiscovery103.topicsWithoutRecordedBodyReview = 992`는 **2026-12-05 탐색 시점**의 기록이다. 뒤의 `docs/idea-official-body-review-addendum-131.json`과 `docs/idea-official-body-digest-backfill-133.json`에는 1,275/1,275 본문 검토·digest가 기록되어 있다. 날짜가 붙은 과거 스냅샷의 수치를 현재 결손으로 세지 않는다. 본문 검토 완료 역시 UI 동작·기능 구현 완료와 다르다.
