# IntelliJ 2026.3 설정 화면 요구사항과 Rocketbrain 소스 대조

2026-12-03 정적 감사. 공식 문서의 화면 계약과 현재 Rocketbrain 소스를 비교했다. 원본 IntelliJ 설치본이나 Rocketbrain 설치본을 이 감사에서 조작하지 않았다. UI 동등성, 설정 적용 결과, 오류 및 재시작 동작은 이 문서로 검증되지 않는다. 0.40.0 패키징과 별도로 **0.41.0 구현 범위**를 제안한다.

## 범위와 판정 단위

- [기존 공식 본문 원장](idea-ui-reference-body-review-20261202.json)은 UI Reference **283개를 이미 본문 판정**했다. 판정은 기존 작업 상세 202, 기존 누락 상세 50, 플러그인·에디션 조건 16, 참고·구식 9, 독립 후보 6이다. `직접 설치본 UI 관찰`과 `Rocketbrain 동등성 검증`은 각각 0이다. 따라서 275개를 새로 제목부터 검토해야 한다는 해석은 맞지 않는다.
- [공식 주제 분류](idea-official-topic-classification-20261202.md)의 “UI Reference 275개는 이 배치에서 본문 판정하지 않았다”는 문장은 **이전 비 UI 우선 배치**만 가리킨다. 같은 문서의 뒤쪽 “UI Reference 283개 본문 판정” 절이 후속 완료를 기록한다. 읽는 사람이 현재 미검토 275개로 오인할 수 있어 다음 문서 정리에서 시제를 명확히 해야 한다.
- 이 감사의 [컨트롤 원장](idea-ui-settings-controls-20261203.json)은 우선 설정 4페이지의 문서상 표 행 **226개**를 추출했다: Advanced Settings 160, Appearance 27, Editor > General > Appearance 22, Editor > General > Editor Tabs 17. 행은 UI 컨트롤 후보이며 기능 수나 기본 설치본의 표시 수가 아니다. Angular·PHP·Ruby·Database 등 조건부 항목을 포함한다.
- 원장은 공식 페이지 URL과 본문 SHA-256, 표 첫 열의 이름·섹션·본문 줄 번호를 보존한다. 생성 시 기존 283페이지 원장의 본문 해시와 로컬 공식 문서 캐시를 대조한다. 이 4페이지 밖의 컨트롤 세부 추출과 개별 설치본 가시성 판정은 아직 하지 않았다.

## 공식 화면 계약과 현재 소스 차이

| 화면·기존 ID | 공식 문서에서 확인한 진입·컨트롤·상태 | Rocketbrain 현재 소스에서 확인한 경로 | 정적 판정 |
| --- | --- | --- | --- |
| [Settings](https://www.jetbrains.com/help/idea/2026.3/settings-preferences-dialog.html), IDEA-113 | 계층형 설정 트리, 왼쪽 위 검색, 프로젝트 전용 설정 표시, `OK` 적용 후 닫기·`Apply` 적용 후 유지·`Cancel` 취소. | `desktop/workbench/rocketbrainTitlebar.ts:5497`의 `openSettingsDialog`는 검색·트리·User/Workspace 대상·Apply/Cancel/OK를 갖는다. `:5530`은 `settingsPages`에 선언되고 구성 키가 있는 페이지만 표시한다. | 기본 셸 **부분 구현**. 프로젝트 전용 표시와 원본 범주의 전체 구조는 미구현/미확인. |
| [Appearance](https://www.jetbrains.com/help/idea/2026.3/settings-appearance.html), IDEA-001·113, IDEA-UI-VIEW-01 | 테마·OS 동기화·폰트·Compact mode·Windows Main menu의 세 배치·토글 팝업 유지·트리 들여쓰기·도구창 바/이름/좌우 배치/크기 기억 등 문서 표 27행. Islands 테마 옵션은 테마 조건부. | `settingsPages`의 Appearance 경로(`:209–212`)는 `window.zoomLevel` 한 필드만 선언. View 메뉴에 일부 도구창 토글 명령(`:525–530`)은 있으나 Settings의 해당 페이지와 상태 계약은 별개다. | **문서 27행과 직접 대응하는 설정 필드 미확인**. 기존 메뉴 토글의 원본 효과는 설치본 대조 필요. |
| [Editor > General > Appearance](https://www.jetbrains.com/help/idea/2026.3/settings-editor-appearance.html), IDEA-001·113, IDEA-UI-VIEW-07 | 커서·줄 번호 Absolute/Relative/Hybrid·메서드 구분선·공백·의도 전구/미리보기 등 표 22행. CSS/PHP/Ruby 항목은 해당 플러그인 조건, Ruby RDoc 옵션은 재시작 후 적용. | `settingsPages`의 Editor > General(`:213–219`)에는 font size와 word wrap만 있고 Appearance 하위 페이지가 없다. | **페이지·22행 경로 누락**. 다른 VS Code 설정이나 엔진 기능 존재 여부와 구별해야 한다. |
| [Editor > General > Editor Tabs](https://www.jetbrains.com/help/idea/2026.3/settings-editor-tabs.html), IDEA-001, IDEA-UI-VIEW-07 | 탭 위치·한 줄/여러 줄/압축·고정 탭 별도 줄·아이콘·확장자·수정 표시·미리보기 탭·탭 한도·초과 시 닫기·닫은 뒤 활성 탭·DB 개체 제목 등 표 17행. DB 제목 두 항목은 Database 도구창/데이터 소스 맥락에서 대조 필요. | `settingsPages`의 id `editor-tabs`가 `['Editor','Code Style']` 아래(`:220–227`)에 있고 필드는 tab size·insert spaces·format on save다. 공식 Editor Tabs 필드는 없다. | **분류·경로 오배치, 17행 누락**. 기존 Code Style 필드는 별도 Code Style 범주로 남겨야 한다. |
| [Advanced Settings](https://www.jetbrains.com/help/idea/2026.3/advanced-settings.html), IDEA-112·113 | 검색 가능한 다수 섹션의 문서 표 160행. Java·Gradle·Project View·Database·Debugger·Run/debug와 플러그인/플랫폼 조건 항목이 섞인다. 일부 변경은 Gradle 재동기화 등 후속 동작을 요구한다. | `settingsPages`에 Advanced Settings 항목 없음(`:208–246`). | **페이지 누락**. 160행 전체를 기본 설치본 필수 컨트롤로 세지 말고 조건별로 나눠야 한다. |
| [Keymap](https://www.jetbrains.com/help/idea/2026.3/settings-keymap.html), IDEA-113 | 기본 키맵 변경 시 자식 사용자 키맵 생성, Duplicate/Rename/Restore/Delete, 동작 검색과 키/마우스 단축키 추가·삭제, Find Action by Shortcut. 시스템 단축키 충돌 버튼은 macOS 조건. | `settingsPages`에 Keymap 없음. `src/keyboard-profile-vscode.js:116–132`는 VS Code QuickPick과 Open Keyboard Shortcuts 경로. | **원본 설정 화면·스킴 편집 흐름 누락**. 실제 키 바인딩의 수와 별도 판정. |
| [Menus and Toolbars](https://www.jetbrains.com/help/idea/2026.3/menus-and-toolbars-appearance-settings.html), IDEA-OFFICIAL-GAP-118, IDEA-UI-VIEW-08 | 메뉴/툴바 트리에서 Add Action, Remove, Edit Icon, Move Up/Down, Restore Actions. Add Action 및 아이콘 선택 하위 대화상자. | `settingsPages`에 Menus and Toolbars 없음. View 토글과 레이아웃 명령은 메뉴 항목 자체를 편집하는 경로가 아니다. | **독립 설정 흐름 누락**. |
| [Plugins](https://www.jetbrains.com/help/idea/2026.3/plugins-settings.html)·[Required Plugins](https://www.jetbrains.com/help/idea/2026.3/settings-required-plugins.html), IDEA-114, IDEA-UI-VIEW-09 | Installed/Bundled/Suggested/Marketplace/사용자 저장소, 저장소·프록시·인증서·ZIP/JAR 설치, Required Plugins의 버전 제약. | `settingsPages`에는 Plugins 페이지가 있고(`:245`), `openSettingsDialog`는 Installed/Bundled/Marketplace와 설치·활성 초안을 제공한다(`:5541`, `:5822–5830`). | **부분 구현**. Suggested·사용자 저장소·Required Plugins 등 문서 분기의 화면/효과는 미구현 또는 미확인. |

위의 “누락”은 **검사한 설정 화면 소스 경로**의 판정이다. 명령 팔레트, VS Code 자체 설정 또는 다른 확장의 기능 부재까지 증명하지 않는다. 반대로 다른 위치의 기능을 원본의 Settings 위치와 흐름이 구현됐다고 계산할 수 없다.

## 일곱 관문 감사

[기존 IDEA-001·113·114 상세 계약](idea-baseline-detailed-contracts-20261202.json)에는 일곱 칸의 문장이 모두 있다. 다만 “확인한다/기록한다” 수준의 일반 문장이 많아서 위 컨트롤별 구체 값이나 원본 설치본 결과를 뜻하지 않는다. 아래는 우선 설정 화면에 한정한 증거 상태다.

| 관문 | 공식 문서에서 확정 가능한 내용 | 현재 Rocketbrain 소스 | 아직 필요한 동일 조건 관찰 |
| --- | --- | --- | --- |
| 진입점 | Settings 검색·트리와 각 페이지 경로, Keymap·Menus and Toolbars 진입 목적. | 공통 Settings 창은 있음. Editor Tabs 경로 오배치; 다섯 범주/하위 페이지 누락. | 원본 설치본의 정확한 메뉴·키·검색 진입과 Rocketbrain의 같은 위치 클릭. |
| 사용 조건 | Windows Main menu, Islands 테마, CSS/PHP/Ruby 플러그인, DB 개체, 기본/사용자 키맵 같은 문서 명시 조건. | `configuration.keys().default`가 없는 페이지를 숨김. 문서상의 제품/플러그인 조건과 일치하는지는 미확인. | 원본 설치본에서 테마·플러그인·프로젝트·DB 조건별 표시/비활성 상태. |
| 팝업·대화창 | Settings 셸, Smooth Scroll Options, 키보드/마우스 단축키 추가, Add Action/아이콘 선택 등이 문서에 명시됨. | Settings 셸은 있음. 세부 하위 대화상자는 조사한 경로에 없음. | 각 버튼을 눌렀을 때 표시되는 실제 컨트롤, 초점, 하위 창. |
| 입력·취소 | OK/Apply/Cancel의 공식 의미, 키맵·탭·메뉴 설정의 입력 유형/일부 선택지. | 공통 설정 초안, Apply/Cancel/OK, 숫자 범위 검증은 있음(`:5801–5845`). 누락 페이지에는 연결되지 않음. | 값 변경 전/후·Cancel·Apply·다시 열기에서 실제 상태와 원상복구. |
| 오류 | 공식 설정 참조 페이지에는 대부분 오류 문구/회복 분기가 적혀 있지 않음. | 범위 오류와 구성 업데이트 실패를 표면화하는 코드가 있음. | 충돌 단축키, 설정 적용 실패, 플러그인 부재/호환성 등 실제 오류 UI. 문서만으로 문구를 만들지 말 것. |
| 성공 | 메인 메뉴 배치·커서/줄 번호·탭 정책 등 설정별 기대 효과가 문서에 설명됨. | Appearance zoom 정도만 이 페이지에서 연결. 설치본 화면 결과는 이 감사에서 0건. | 원본과 Rocketbrain에서 같은 입력·포커스·프로젝트로 적용 결과 비교. |
| 재시작·보존 | Settings Apply/OK, Ruby RDoc의 재시작 후 적용, Gradle source 동기화 같은 일부 후속 조건이 문서에 명시됨. | `configuration.updateValue` 저장 경로는 있으나 누락 컨트롤의 보존 경로 없음. | 창/앱 재시작, 프로젝트 전환, 플러그인 토글 후 값·효과 보존 범위. |

이 감사가 추가한 **원본 설치본 직접 관찰 0건**, **Rocketbrain 설치본 동일 조건 완료 0건**. 문서 표 226행과 기존 원장의 7개 수락 문장을 완료율 분자로 올리지 않는다.

## 0.41.0 구현 우선순위 제안

1. **Settings 구조와 적용 모델:** 공식 범주 트리, 검색 결과의 위치, 프로젝트/전역 표시, Apply/OK/Cancel과 실패 시 초안 보존을 먼저 일치시킨다. 각 페이지는 지원 설정이 0개라고 숨기지 말고 제품·플러그인 조건으로 표시 여부를 결정한다.
2. **View와 편집기의 일상 설정:** Appearance, Editor > General > Appearance, Editor > General > Editor Tabs를 원본 경로에 배치한다. Main menu 세 배치·토글 팝업 유지·도구창 표시, 줄 번호 세 모드·메서드 구분선·공백 표시, 탭 위치/다중 행/고정/미리보기/닫기 정책을 실제 Workbench 상태에 연결한다. 기존 tab size·insert spaces·format on save는 Code Style로 바로잡는다. DB 개체 제목은 DataGrip 맥락과 함께 별도 확인한다.
3. **사용자 설정 편집 흐름:** Keymap 스킴 복제·동작 검색·키/마우스 지정과 Menus and Toolbars의 Add/Remove/Move/Restore 및 하위 대화상자를 연결한다. 단축키 목록 존재와 이 편집 화면은 별도 수락 항목으로 둔다.
4. **조건부 분기:** Advanced Settings 160행은 Java/Gradle·프로젝트·DB·디버거·실행 관련 항목부터 제품·플러그인·프로젝트 적용 조건을 확정한 뒤 단계적으로 연결한다. Plugins의 Suggested/저장소/Required Plugins도 별도 분기로 취급한다. 이 범위를 0.41.0 한 번에 160행 완료로 표시하지 않는다.

새 ID를 임의로 226개 만들 필요는 없다. `IDEA-001`, `IDEA-113`, `IDEA-114`, `IDEA-UI-VIEW-01/07/08/09`, `IDEA-OFFICIAL-GAP-118` 아래에 **설정 페이지·하위 팝업·조건별 수락 행**을 추가하는 것이 기존 전수 원장의 구조와 맞는다. 이후 Craft Anything CLI로 원본 설치본을 직접 관찰한 결과를 [관찰 오버레이](requirements-observations-20261202.json)의 원본/현재/동일 조건 채널에 기록해야 한다.

## 재생성·검사

공식 문서 캐시는 저장소 밖 `D:\Workspace\Rocketbrain-Reference-Audit-20261202\idea-pages`에 보존되어 있다. 다음 명령은 4개 문서의 URL과 본문 해시를 검증하고 컨트롤 원장을 재생성·비교한다.

```powershell
node scripts/build-idea-ui-settings-controls.mjs --cache 'D:\Workspace\Rocketbrain-Reference-Audit-20261202\idea-pages' --check
```

이 명령은 **문서 무결성과 표 행수**만 검사한다. 원본 또는 Rocketbrain 설치본 UI 시험은 수행하지 않는다.
