# Desktop 0.244.0 Tools › Actions on Save

설정 창에 원본 DataGrip과 IntelliJ IDEA의 Tools › Actions on Save 페이지를 옮겼다. 0.243.0에서 Editor › Code Style에서 뺀 저장할 때 서식 맞추기는 이제 원본처럼 이 페이지의 Reformat code 줄에 있다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3을 숨은 데스크톱에서 관찰 에이전트로 보았다. 설정 창은 Escape로 닫았고 Apply나 OK는 누르지 않았다. 체크 상자는 누르지 않았다.

- 관찰 에이전트의 마우스 이벤트가 설정 창 위를 덮는 glass pane으로 가서 클릭이 먹지 않았다. 그 아래 layered pane에서 받을 부품을 찾도록 고쳤다(`observer/rb-observe-0244.jar`).
- 페이지는 표 하나와 그 아래 "Configure autosave options…" 링크다. 표 머리는 Action과 Activated On이고, 두 칸 사이 세로선은 머리에만 있다(`orig-dg/settings-actions-on-save-0244.png`).
- DataGrip의 줄은 꺼진 "Reformat code" 하나다. 오른쪽에 "All file types" 목록 링크, Activated On 칸에 흐린 "Any save"가 있다. 마우스를 줄에 올리면 줄 배경이 밝아지고 "Configure scope…" 링크가 나타난다(`settings-actions-on-save-hover-0244.png`).
- "All file types"를 누르면 맨 위 "All file types"와 그 아래 파일 형식마다 체크 상자가 있는 목록이 열린다(`actions-on-save-file-types-popup-0244.png`).
- "Configure scope…"는 Editor › Code Style을 Formatter 탭으로 열고 포커스는 Scheme 콤보에 간다(`settings-configure-scope-press-0244.png`).
- "Configure autosave options…"는 Appearance & Behavior › System Settings를 Files 부분이 보이게 열고 포커스는 트리의 그 줄에 간다(`settings-autosave-link-click-0244.png`).
- IntelliJ IDEA의 줄은 차례로 Reformat code, Optimize imports, Rearrange code, Run code cleanup("Applies fixes from the code cleanup inspections"), Run stylelint --fix("Stylelint integration disabled"), Run eslint --fix("ESLint integration disabled"), Run Prettier("Prettier integration disabled"), Build project("Not triggered while running/debugging", Activated On은 "Any save and external change"), Update copyright notice("No copyright is configured")다. stylelint, eslint, Prettier, copyright 줄에는 체크 상자가 없다(`orig-idea/settings-actions-on-save-0244.png`).
- IntelliJ IDEA에서 마우스를 올리면 나오는 링크는 Reformat code의 Configure scope…, Rearrange code의 Configure arrangement rules…, Run code cleanup의 Configure inspections…, stylelint의 Enable Stylelint…, eslint의 Enable ESLint…, Prettier와 copyright의 Configure…, Build project의 Compiler settings…다. All file types(Reformat code, Optimize imports)와 Project Profile(Run code cleanup) 목록 링크는 늘 보인다.
- 표 테두리, 머리 24px, DataGrip 줄 30px, 메모가 있는 IntelliJ IDEA 줄 54px, 체크 상자와 이름 위치, 링크 끝, Activated On 칸 폭(155px)은 화면의 픽셀로 쟀다.

## 0.243.0까지

설정 창에 Tools와 Actions on Save가 없었다. 0.242.0까지는 Rocketbrain이 만든 Editor › Code Style 페이지에 Format on save 줄이 있었고, 0.243.0에서 그 페이지를 원본으로 바꾸며 뺐다.

## 바꾼 것

- 두 모드 설정 창의 트리에 Tools와 그 아래 Actions on Save가 원본 순서 자리에 있다. Tools 묶음 페이지에는 Rocketbrain이 쓴 설명과 링크가 있다.
- 페이지는 위에 적은 원본 표와 줄, 메모, Activated On 글자, 링크를 모드마다 그대로 보인다. 마우스를 올린 줄은 배경이 바뀌고 그 줄의 링크가 나타난다. 키보드로 줄 안에 포커스가 있어도 나타난다.
- 동작이 있는 줄은 둘이다. 고친 값은 Apply로 저장되고 Revert changes와 트리의 변경 표시가 다른 페이지와 같이 동작한다.
  - Reformat code는 `editor.formatOnSave`다. 저장할 때 Rocketbrain의 SQL과 Java 포맷터가 돈다.
  - IntelliJ IDEA의 Optimize imports는 `editor.codeActionsOnSave`의 `source.organizeImports`다. "Any save"에 맞게 자동 저장 때도 돌도록 `always`로 둔다. 이 설정의 다른 항목은 그대로 둔다.
- Configure scope…는 원본처럼 Editor › Code Style을 Formatter 탭으로 연다. Rocketbrain의 Scheme 콤보는 꺼져 있어 포커스는 Formatter 탭에 간다.
- Configure autosave options…는 원본처럼 Appearance & Behavior › System Settings를 열고 포커스를 트리의 그 줄에 둔다.
- 나머지 체크 상자와 링크, All file types와 Project Profile 목록 링크는 꺼져 있다.
- 설정 이름(`editor.formatOnSave`)으로 설정을 열면 Reformat code에 포커스가 간다.
- 코드는 `desktop/workbench/rocketbrainActionsOnSavePage.ts`에 있다.
- 0.243.0 설치본에서 Editor › Code Style의 "Line separator:" 라벨이 Segoe UI에서 84.4px로 84px 칸을 넘어 두 줄로 꺾였다. 원본처럼 한 줄로 둔다.

## 시험

- `test/desktop-workbench-actions-on-save.test.js`: 두 모드의 줄과 메모, 링크, Activated On, 표 머리, 트리 위치, Reformat code와 Optimize imports의 저장(다른 code action 항목과 예전 목록 형식 유지), Configure scope…와 Configure autosave options…의 이동과 포커스, 설정 이름으로 열 때의 포커스를 본다.
- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 표 머리와 줄 높이, 체크 상자와 이름 위치, 링크 끝, Activated On 칸, 자동 저장 링크 위치를 원본 픽셀과 비교한다.
- `test/desktop-settings-catalog.test.js`: 두 모드의 트리 순서에 Actions on Save가 들어간다.
- `test/settings-page-title-layout.test.js`의 Code Style 시험은 "Line separator:" 라벨이 한 줄인지도 본다.

## 남은 차이

- All file types 목록과 Project Profile 목록이 열리지 않는다. Reformat code는 Rocketbrain에 포맷터가 있는 모든 파일에 적용된다.
- 원본 제목 옆의 프로젝트 설정 표시 아이콘이 없다.
- 원본은 Configure scope… 뒤 포커스가 Scheme 콤보에 가지만 Rocketbrain은 Formatter 탭에 간다.
- Configure autosave options… 뒤 System Settings 페이지를 Files 부분으로 내려 보이지 않는다.
- 표 줄을 키보드로 고르는 동작은 원본에서 보지 못해 넣지 않았다. 체크 상자는 Tab으로 간다.

## 설치본 결과

CI 실행 48992567419의 산출물(SHA-256 1cbb21f3…e5a9)을 받아 격리 폴더에 설치했다. 설치 파일 SHA-256은 f79dd743dd6b836ba3907c2ac25da452f41d4de6c6da406ef08104e557ba99e8이다. 설치본을 숨은 데스크톱에서 CDP로 조작했다.

- Database 모드에서 Tools 묶음 페이지의 Actions on Save 링크로 페이지가 열리고 트리 줄이 골라졌다. 표는 머리글 25px, 줄 30px, 체크 상자 13px, 이름 37px, 링크와 둘째 열 사이 7px, 둘째 열 156px, 표 아래 Configure autosave options… 5px로 브라우저 시험과 같았다.
- Configure scope… 링크는 마우스가 줄 위에 있을 때만 보였고, All file types 목록 표시는 늘 보이고 꺼져 있었다.
- Reformat code를 켜자 트리에 변경 표시와 Revert가 나왔고 Apply로 `editor.formatOnSave: true`가 저장됐다. 그 뒤 한 줄 SQL 파일을 고쳐 저장하자 디스크의 파일이 `select a,b` / `from t` / `where x=1` 세 줄로 바뀌었다.
- Configure scope…는 Editor › Code Style의 Formatter 탭으로 가서 탭에 포커스를 두었고, 뒤로 가기로 Actions on Save에 돌아왔다. Configure autosave options…는 Appearance & Behavior › System Settings로 가서 트리 줄에 포커스를 두었다.
- Java 모드에서 아홉 줄이 원본 순서와 표시대로 보였고 줄 높이는 54px였다. Optimize imports를 켜고 Apply하자 `editor.codeActionsOnSave`에 `source.organizeImports: always`가 저장됐다.
- Maven 프로젝트 복사본에서 Java 엔진이 쓰지 않는 `import java.util.Map;`에 표시를 한 뒤, 파일을 고쳐 저장하자 디스크의 파일에서 그 줄만 지워지고 `import java.util.List;`는 남았다.
- Editor › Code Style General 탭의 Line separator:, Hard wrap at:, Visual guides: 라벨이 모두 18px 한 줄로 보였다.
