# Desktop 0.255.0 Editor › General › Auto Import

설정 창에 Editor › General › Auto Import 페이지를 원본 IntelliJ IDEA와 DataGrip의 자리와 순서대로 넣었다. DataGrip은 XML 묶음 하나만 보이고, IntelliJ IDEA는 XML, TypeScript / JavaScript, Java, Kotlin, Ktor 묶음을 보인다. JavaScript와 TypeScript 상자는 Code OSS의 완성 import를 켜고 끄며, Java의 첫 목록은 Java 엔진이 완성에서 제안하는 정적 멤버 목록이다. 이 목록은 원본처럼 Add와 Remove로 고칠 수 있다.

## 원본 기록

- `orig-idea/settings-auto-import-0252.png`, `.json`, `orig-idea/settings-auto-import-t-0254.png`, `.json`과 `orig-dg/settings-auto-import-0252.png`, `.json`.
  - XML: Show auto-import tooltip(켜짐).
  - TypeScript / JavaScript: Add JavaScript imports automatically(켜짐)와 그 아래 설명 "Find more configuration options in Code Style"(Code Style은 링크), 들여쓴 On code completion, With auto-import tooltip(모두 켜짐). TypeScript도 같고, 끝에 Unambiguous imports on the fly(꺼짐, 도움말 표시)가 더 있다.
  - Java: Show auto-import tooltip for: 다음 같은 줄에 Classes, Static methods and fields(모두 켜짐). Insert imports on paste: 목록(Always, Never, Ask 중 Always). Add unambiguous imports on the fly, Optimize imports on the fly(모두 꺼짐, 도움말 표시). Include auto-import of static members in completion: 아래 Add, Remove 도구 줄과 빈 표, 두 줄 설명. Exclude from auto-import and completion: 아래 같은 모양의 빈 표와 한 줄 설명.
  - Kotlin: Add unambiguous imports on the fly, Optimize imports on the fly(모두 꺼짐). Ktor: Add imports for Ktor modules automatically(꺼짐).
  - 원본의 두 표는 `/table`로 읽었을 때 줄이 없었다. Remove는 줄을 고르기 전까지 비활성이다.
- 줄 자리는 제목 띠 아래에서 잰 가운데 값이다. XML 53.5, TypeScript / JavaScript 131.5, Java 429.5, Kotlin 970.5, Ktor 1077.5. 설명이 붙은 상자와 다음 줄은 52px 떨어져 있다. 표는 571px 너비에 도구 줄 24px와 표 91px이다. 표 아래 설명은 7px 아래에서 시작한다.
- DataGrip은 XML 묶음(53.5)과 상자(82.5)만 있다.

## 바꾼 것

- Auto Import 페이지를 Editor › General 맨 앞에 넣었다. 두 모드 트리에 모두 있다.
  - Add JavaScript imports automatically: `javascript.suggest.autoImports`. Add TypeScript imports automatically: `typescript.suggest.autoImports`. 끄면 그 아래 줄들이 비활성이 된다.
  - 두 상자 아래 설명은 원본처럼 상자의 설명 줄로 보이고, 끝의 Code Style은 동작 없는 링크다.
  - 정적 멤버 목록은 `rocketbrain.java.staticImport.favorites`를 보인다. Add를 누르면 목록 끝에 입력 줄이 생기고, Enter나 다른 곳을 누르면 이름이 들어가고 Escape는 버린다. 빈 이름이나 이미 있는 이름은 넣지 않는다. 줄을 고르면 Remove가 켜지고, Delete 키도 같은 일을 한다. 목록을 처음 모양으로 되돌리면 Apply가 꺼진다.
  - 나머지 상자, 붙여넣기 목록, 제외 목록은 동작이 없어 기록된 표시로 비활성이다.
- 표 아래 설명과 붙여넣기 목록의 간격을 원본에 맞췄다.

## 시험

- `test/desktop-workbench-auto-import.test.js`: 두 모드의 묶음과 처음 값, 비활성 줄을 확인한다. TypeScript 상자를 끄면 그 아래 줄이 비활성이 되고, 다시 켜면 Apply가 꺼진다. JavaScript 상자를 끄고 Apply하면 false를 쓴다. 정적 멤버 목록에서 Escape는 입력 줄을 버리고, Enter는 이름을 넣어 고르며, 있는 이름은 넣지 않는다. 넣은 줄을 지우면 Apply가 꺼지고, 첫 줄을 지워 Apply하면 남은 목록을 쓴다. Cancel 뒤에는 쓰지 않는다.
- `test/settings-editor-general-layout.test.js`: 두 모드의 줄 가운데와 표 위아래가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 Auto Import가 있다.
- 전체 오프라인 시험: 4,951개 중 4,611 통과, 338 건너뜀, 실패 2개는 이전부터 있던 Project Space 시험이다.

## 남은 차이

- 원본 정적 멤버 표는 비어 있지만 Rocketbrain 목록에는 Java 엔진의 기본 일곱 줄(java.lang.Math.* 등)이 있다. 이 줄이 없으면 JUnit 단언 같은 정적 멤버가 완성에 나오지 않기 때문이다.
- Optimize imports on the fly 오른쪽의 프로젝트 설정 표시는 없다.
- 도움말 표시의 설명은 Rocketbrain 문장이다.
- XML, Kotlin, Ktor 상자와 붙여넣기 목록, 제외 목록은 동작하지 않는다.

## 첫 설치본의 결함

CI 실행 49049345693(커밋 5d79b02e)은 처음에 Code OSS 빌드가 내장 확장 릴리스를 GitHub API에서 읽다 403으로 실패했다. 다시 돌린 빌드를 설치해 확인하니 정적 멤버 목록이 Java 엔진의 기본 일곱 줄을 다 보이려고 200px까지 늘어났고, 그 아래 줄이 모두 86px 내려갔다. 원본 목록은 115px 그대로이고 넘치는 줄은 목록 안에서 스크롤된다.

- 높이가 기록된 목록은 그 높이를 지키고 넘치는 항목을 안에서 스크롤한다(정적 멤버, 제외 목록, Code Completion의 Custom aliases).
- 배치 시험은 이제 두 줄짜리 가짜 목록 대신 실제 기본 목록으로 잰다.
- 빌드 단계에 작업 토큰을 넘겨 GitHub API 요청이 인증되게 했다(커밋 0a0c2e6f).

## 설치본 결과

CI 실행 49053811942(커밋 db6f9cae)의 산출물을 `_local/candidates-255/qa-install-02550`에 설치했다(설치 파일 SHA-256 200c6e66…f429, 제품 0.255.0, 확장 0.305.114). 새 프로필 s106에서 확인했다.

- IntelliJ IDEA 모드 트리의 Editor › General 첫 자리에 Auto Import가 있다. 묶음 제목과 줄 가운데는 XML 53.5, 82.5, TypeScript / JavaScript 131.5, Java 429.5, 정적 멤버 표 601.6–716.6, 제외 표 792–907, Kotlin 971.4, Ktor 1078.4다. 첫 설치본처럼 늘어나지 않고 원본과 1px 안이다.
- 정적 멤버 목록은 일곱 줄을 115px 안에 두고 휠로 안에서 스크롤했다. 페이지는 따라 움직이지 않았다.
- Add를 누르고 java.util.Objects.*를 쳐서 Enter, Apply하면 설정에 여덟 줄이 들어갔다. 한 줄을 골라 Remove하고 Apply하면 그 줄이 빠진 일곱 줄이 들어갔다.
- Add JavaScript imports automatically를 끄고 Apply하면 `"javascript.suggest.autoImports": false`가 들어갔다.
- DataGrip 모드 Auto Import에는 XML 묶음만 있다(53.5, 82.5).
- 결함 두 가지를 찾았다. Add로 생긴 입력 줄과 넣은 줄이 목록 아래에 있어도 그 자리로 스크롤하지 않는다. Apply를 누르면 목록 스크롤이 맨 위로 돌아간다. 0.257.0에서 고친다.
