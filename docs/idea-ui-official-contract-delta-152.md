# IntelliJ IDEA UI 공식 본문 재대조: 세부 계약 제안

2026-12-06. 공개 [IntelliJ IDEA 2026.3 도움말](https://www.jetbrains.com/help/idea/2026.3/)의 도구막대·도구창·탐색·코드 정보·첫 실행·SDK 본문을 읽고 기존 [46개 P0 화면 계약](requirements-coverage-ledger-20261202.json), [216행 기능표](feature-status.json), [View 흐름](idea-view-customization-20261202.json)과 대조했다. 원본 프로그램의 코드·바이너리·자산은 읽지 않았고 원본/설치본 GUI 입력도 하지 않았다. 아래는 **제안**이며 기존 분모·구현 상태·쌍 수락 건수를 변경하지 않는다.

## 목록 시점 정정

[공식 주제 색인](idea-official-topic-census-20261205.json)의 `topicsWithoutRecordedBodyReview: 992`는 그 파일을 만든 시점의 값이다. 후속 `idea-official-body-review-addendum-*.json`에 989개 주제, 기존 [UI Reference 본문 원장](idea-ui-reference-body-review-20261202.json)에 283개 주제가 기록되어 있다. 나머지 3개(`project-security`, `set-up-a-git-repository`, `set-up-a-github-account`)도 가져오기/기존 본문 원장에 기록되어 있어 현재 색인 1,275개에 본문 기록이 대응한다. 본문 수집·요약은 독립 동작 분류의 정확성이나 원본 설치본 관찰을 증명하지 않는다. [기존 1,244개 기준선 검사](../scripts/check-reference-census.mjs)와 1,275개 최신 색인의 분모도 구분한다.

## 보완할 입력·화면 계약

### IDEA-UI-152-01 · 선언 미리보기와 Quick Definition 분리 (P0 하위 계약)

기존 `IDEA-015`·`P0-SCREEN-046`에 연결한다. [공식 Definition 도움말](https://www.jetbrains.com/help/idea/2026.3/viewing-definition.html)은 Ctrl+호버 링크와 `Ctrl+Shift+I` Quick Definition을 별도 진입으로 설명한다. [현재 소스 기록](idea-quick-definition-source-20261203.md)의 Java 경로는 Code OSS 인라인 Peek이므로 원본의 떠 있는 팝업과 같은 위치·메뉴라고 판정하지 않는다.

- **진입·조건:** 같은 Java 호출에서 Ctrl+호버, Ctrl+클릭, `Ctrl+Shift+I`, View → Quick Definition을 각각 열고 단일/복수/정의 없는 기호와 엔진 준비 전후를 구분한다.
- **팝업·입력:** Quick Definition의 기준 좌표·소스 본문·Options → Open in Find Tool Window 및 Edit Source(`F4`)를 기록한다. Ctrl+호버 툴팁과 Ctrl+클릭의 별도 탭 이동도 각각 기록한다.
- **취소·오류·성공:** Escape·바깥 클릭 뒤 호출 탭·커서 보존, 미해결 대상 표시, Find/편집기로 전환한 후 정확한 선언 파일·위치를 확인한다.
- **지속:** 같은 프로젝트 재시작과 재분석 후 첫 호버/팝업 위치·선택 동작을 비교한다. 원본의 세부 동작은 설치본 입력 전까지 미확정이다.

### IDEA-UI-152-02 · Parameter Info 팝업 설정 (P1 하위 계약)

기존 `IDEA-008`에 연결한다. [공식 Code reference 정보](https://www.jetbrains.com/help/idea/2026.3/viewing-reference-information.html)는 괄호 입력·완성 선택 뒤 자동 Parameter Info, `Ctrl+P` 수동 재호출, 팝업 지연·자동 표시 여부·전체 메서드 시그니처 설정을 구분한다. 현재 키 경로는 `editor.action.triggerParameterHints`이며 팝업 표시 설정의 원본 배치는 별도 대조가 필요하다.

- **진입·조건:** Java 오버로드 호출에서 여는 괄호, 완성 후보 선택, 팝업 종료 후 `Ctrl+P`를 나눠 시험한다.
- **팝업·입력:** 현재 인수·복수 시그니처 강조, 기본 간략 서명과 Settings → Editor → General → Code Completion → Popup의 전체 서명·지연·자동 표시 끄기를 기록한다.
- **취소·오류·성공:** Escape와 소스 변경·미해결 호출에서 팝업/커서 상태를 확인하고, 지연 설정 후 다시 입력했을 때 자동/수동 표시가 실제로 달라지는지 확인한다.
- **지속:** 설정 저장·프로젝트 재열기 후 지연값과 전체 서명 표시를 비교한다.

### IDEA-UI-152-03 · Show Siblings 구현 탐색 팝업 (P1 독립 후보)

[공식 Source code navigation](https://www.jetbrains.com/help/idea/2026.3/navigating-through-the-source-code.html)은 메서드에서 View → Show Siblings를 열어 이웃 클래스의 구현을 팝업에서 훑고, 소스 이동·편집·Find 도구창 이동을 제공한다. 기존 계층 `IDEA-017/018`과 일반 정의 이동 `IDEA-015`의 화면·입력은 이 팝업을 대신하지 않는다. 조사한 Rocketbrain 소유 Java/Workbench 명령 경로에서는 이름이 일치하는 Show Siblings 경로를 찾지 못했으며, 상속된 Code OSS 경로 전부를 부정하는 결과는 아니다.

- **진입·조건:** 여러 자식 클래스에서 재정의한 메서드에 커서를 놓고 View → Show Siblings를 연다. 구현 하나·여러 개·없는 경우를 구분한다.
- **팝업·입력:** 후보 목록·소스 미리보기·선택·Find 도구창으로 보내기·소스 편집 진입 위치를 기록한다.
- **취소·오류·성공:** Escape와 바깥 클릭은 호출 파일과 커서를 보존한다. 선택 후 정확한 구현으로 이동하고 뒤로 가기가 호출 지점을 복원하는지 확인한다.
- **지속:** 이 팝업 자체의 저장 상태는 공식 문서에서 확정하지 않았다. 프로젝트 재분석 뒤 후보 갱신만 설치본에서 확인한다.

### IDEA-UI-152-04 · 프로젝트 JDK 자동 선택과 IDE 런타임 구분 (P1 하위 계약)

기존 `IDEA-042`, `P0-SCREEN-023`, 첫 실행 `P0-SCREEN-031`에 연결한다. [공식 SDK 설명](https://www.jetbrains.com/help/idea/2026.3/sdk.html)은 `.sdkmanrc`·`.tool-versions`가 요구하는 JDK의 프로젝트 열기 시 자동 설정, 미설치 버전의 다운로드 힌트, 설치됐지만 미설정인 JDK의 프로젝트 선택, Advanced Settings의 자동 설정 해제를 설명한다. [첫 실행 Home](https://www.jetbrains.com/help/idea/2026.3/run-for-the-first-time.html)은 프로젝트 선택 전 기본 화면이고, [Boot Java runtime](https://www.jetbrains.com/help/idea/2026.3/switching-boot-jdk.html)은 프로젝트 SDK와 분리된 별도 고급 동작이다. Rocketbrain Java 엔진 설정 화면과 프로젝트 JDK를 하나의 선택으로 간주하지 않는다.

- **진입·조건:** 새 Home과 `.sdkmanrc`/`.tool-versions`가 있는 프로젝트 열기를 구분하고, JDK 설치·미설치·서로 다른 모듈 JDK·자동 설정 해제 상태를 시험한다.
- **팝업·입력:** 프로젝트 JDK 다운로드/선택 힌트와 Project Structure의 SDK 목록, Advanced Settings의 자동 설정 체크를 기록한다. Help → Find Action → Choose Boot Java Runtime은 별도 진입으로 둔다.
- **취소·오류·성공:** 다운로드 취소·설치 실패에서 프로젝트 파일을 바꾸지 않고 선택을 다시 할 수 있는지, 정상 선택 후 Java 분석·빌드·터미널의 `JAVA_HOME`/`PATH`가 해당 프로젝트 JDK를 따르는지 확인한다.
- **지속:** 재열기·다른 프로젝트 전환 뒤 전역 SDK 목록, 프로젝트/모듈 선택, 자동 설정 옵션을 따로 확인한다. Code OSS 기반 앱의 실행 런타임은 JVM이 아니므로 Boot Runtime 동작은 제품 의미를 따로 판단할 계약으로 남긴다.

### IDEA-UI-152-05 · 메인 도구막대의 두 편집 진입점 (P1 하위 계약)

기존 `IDEA-001`, `IDEA-OFFICIAL-GAP-118`, `IDEA-UI-VIEW-08`에 연결한다. [공식 Menus and toolbars](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html)은 도구막대 우클릭의 **Add Action to Main Toolbar** 빠른 목록과 **Customize Toolbar…** 전체 대화창을 구분한다. Rocketbrain 소스에는 두 레이블이 있으나 원본과 같은 좌표·항목 그룹·실제 결과는 입력 전까지 미확정이다.

- **진입·조건:** 기본/사용자 레이아웃과 도구막대 표시/숨김 상태에서 우클릭 두 경로를 연다.
- **팝업·입력:** 빠른 목록에서 액션을 한 번 추가하고, 전체 대화창에서 섹션 선택·액션/구분선 추가·순서 변경·제거·복원을 각각 수행한다.
- **취소·오류·성공:** 대화창 취소 뒤 배치 불변, 중복/사용 불가 액션의 표시, 저장 뒤 상단의 정확한 위치와 클릭 기능을 확인한다. 공식 도움말은 오류 문구와 취소 위치를 지정하지 않으므로 원본에서 채운다.
- **지속:** 프로젝트·창 재열기와 View → Appearance → Toolbar 숨김/복원 뒤 사용자 배치가 유지되는지 대조한다.

## 새 건수와 검증 상태

`IDEA-UI-152-03`만 독립 팝업 후보로 제안한다. 나머지 4개는 기존 요구사항의 세부 관문이며 216행이나 정식 P0 46개·322관문에 더하지 않는다. 현재 소스의 명령 존재는 화면 동등성을 증명하지 않는다. 원본 IntelliJ와 Rocketbrain 설치본에 같은 프로젝트·프로필·포커스·입력을 넣어 각 관문을 관찰하기 전까지 수락 수는 **0**이다.
