# Desktop 0.297.0 Inspections와 Intentions 설정

Settings의 Editor › Inspections와 Editor › Intentions를 원본처럼 만들었다. Inspections의 프로필은 원본과 같은 `.idea/inspectionProfiles` 파일에 저장되고, 편집기의 경고가 그 설정을 따른다. Intentions에서 끈 항목은 Alt+Enter 목록에 나오지 않는다. 0.296.0을 설치해 보고 찾은 문제 네 가지도 고쳤다.

## 원본 기록

IntelliJ IDEA와 DataGrip 2026.3을 숨긴 데스크톱에서 관찰했다. 그림과 목록은 `orig-idea/pages-0297`과 `orig-dg/pages-0297`, Intentions의 전체 목록은 `pages-0292`에 있다. 원본에서는 Apply나 OK를 누르지 않았다.

Inspections

- 맨 위에 프로필 고르기(폭 194)와 톱니 메뉴가 있다. 메뉴의 줄은 Copy to IDE(또는 Project)…, Duplicate…, Rename…, Add Description…, Restore Defaults, Delete…, Export…, Import Profile…다.
- 그 아래에 검색(폭 138), Filter, Expand All, Collapse All, Reset to Empty, Add, Remove가 한 줄로 있다.
- 트리의 줄 높이는 21이다. 검사 하나나 묶음을 고르면 트리가 좁아지고 오른쪽에 설명과 Scope, Severity, Highlighting in editor 세 칸이 나온다. 검사에 따라 그 아래에 Options가 있다.
- 범위를 더하면 세 칸이 표로 바뀐다. 마지막 줄은 Everywhere else다. 표의 순서는 프로필 전체가 함께 쓰고 Scopes Order 창(460×317)에서 바꾼다.
- 검색은 이름과 묶음과 설명에서 찾고, 찾은 낱말마다 표시한다.
- 기본값과 다른 검사와 그 묶음의 이름은 파랗다.

Intentions

- 왼쪽에 Expand All, Collapse All, 검색, 체크 트리(줄 높이 24)가 있다. 오른쪽에 설명과 Before, After 코드가 있다. 동작이 걸리는 자리에는 깜박이는 테두리가 있다.
- 처음에는 모든 묶음이 열려 있고 첫 묶음이 골라져 있으며 초점은 검색에 있다.
- 하나를 끄면 제목 옆에 Revert changes가 나오고 묶음의 체크는 가운데 줄로 바뀐다.

## 바꾼 것

Inspections

- `src/inspections/catalog.json`, `options.js`: 두 원본의 검사 이름, 묶음, 기본 심각도와 옵션의 이름. 설명은 옮기지 않았다.
- `src/inspections/checks.js`: Rocketbrain이 실제로 하는 검사와 그 문제 번호. 설명은 새로 썼다. Java 엔진, SQL 검사, TypeScript, CSS, JSON, Markdown의 문제와 이어져 있다.
- `src/inspections/profile.js`: 원본 형식의 프로필 파일을 읽고 쓴다. 모르는 내용은 그대로 남긴다.
- `src/inspections/inspections-vscode.js`: 프로젝트 프로필과 IDE 프로필, 파일이 밖에서 바뀔 때의 처리, Java 엔진에 줄 설정 파일.
- `src/inspections/java-empty-blocks.js`: 빈 if, 빈 catch, 빈 finally 검사.
- `desktop/workbench/rocketbrainInspectionsPage.ts`: 설정 화면.
- `desktop/workbench/rocketbrainInspectionProblems.ts`: 편집기와 Problems 창에 나오는 문제를 프로필에 따라 빼거나 심각도와 모양을 바꾼다. 범위가 있는 프로필은 파일마다 다르게 적용한다.
- Java 엔진은 프로필이 바뀌면 프로젝트를 다시 검사한다.
- CSS의 겹친 속성과 0 뒤의 단위, Markdown의 끊어진 링크 검사를 켰다. 보일지는 프로필이 정한다.

Intentions

- `desktop/workbench/rocketbrainIntentionsPage.ts`: 설정 화면과 두 원본의 목록(IDEA 619개, DataGrip 88개).
- `desktop/workbench/rocketbrainIntentionFilter.ts`: 끈 항목을 Alt+Enter 목록과 전구에서 뺀다.
- 끈 항목은 사용자 설정 `rocketbrain.editor.disabledIntentions`에 저장된다.

0.296.0에서 찾은 문제

- 편집기 밖에서 Shift+F10이나 Shift+F9를 누르면 제목줄에서 고른 구성이 실행된다. 전에는 구성을 다시 물었다.
- 저장하지 않은 파일에서도 줄 번호 옆의 실행 화살표가 남는다.
- Undock으로 바꾼 창을 닫았다 열어도 크기가 그대로다.
- Window로 떼어 낸 창을 Shift+Escape로 닫을 때 확인 창이 나오지 않는다.

공통

- 화면보다 긴 하위 메뉴가 창 안으로 올라오고, 창보다 길면 스크롤된다.
- Settings에서 Apply를 누른 뒤 아래쪽에 나오던 "N changes applied." 문구를 없앴다. 원본에는 없다. 실패했을 때의 안내는 남아 있다.

첫 빌드(Actions 실행 49368310653)를 설치해 찾은 문제. 모두 고쳐서 다시 빌드했다.

- 확장이 시작되지 않았다. 작업 공간의 모드가 프로필을 읽기 전에 정해지는데, 그때 빈 프로필을 썼다.
- 프로필을 바꿔도 Java 엔진의 경고가 그대로였다. Code OSS의 저장 폴더 주소가 `vscode-userdata:`로 시작해서 엔진이 파일을 열지 못했다. 이제 `file:` 주소를 준다.
- 심각도를 바꿔도 편집기의 표시가 그대로였다. Code OSS가 서비스를 대리 객체로 주고 그 객체가 처음 쓴 함수를 계속 갖고 있어서, 바꿔 넣은 함수가 불리지 않았다.
- 심각도, 범위, 톱니, 필터 메뉴가 Settings 창 뒤에 열렸다.
- Markdown의 끊어진 링크는 출처 이름이 없어 프로필을 따르지 않았다.
- 프로젝트 트리처럼 목록에 초점이 있으면 Shift+F10이 실행 대신 메뉴를 열었다. 이제 목록의 메뉴는 메뉴 키로 열린다.
- Window로 떼어 낸 창을 Shift+Escape로 닫을 때 확인 창이 여전히 나왔다.

## 원본과 다른 점

- Rocketbrain에 없는 검사와 동작은 원본의 체크 표시를 그대로 보이고 흐리다. 검사는 99개, Intentions는 IDEA 쪽 26개를 켜고 끌 수 있다. DataGrip의 SQL Intentions는 아직 없다.
- RegExp와 Structural Search로 검사를 만드는 줄은 흐리다. 심각도를 새로 만드는 단추도 흐리다.
- 옵션 가운데 일부만 동작한다. 나머지는 기록된 값으로 흐리게 나온다.
- Alt+Enter 목록에는 검사를 끄거나 그 설정으로 가는 줄이 아직 없다.
- Highlighting in editor는 색 배합의 색이 아니라 Code OSS의 물결선, 흐린 글, 취소선으로 나온다.

## 시험

- `test/inspections.test.js`, `test/inspections-vscode.test.js`: 프로필 파일, 이름이 겹칠 때, 읽을 수 없는 파일, 밖에서 바뀐 파일, 범위의 순서.
- `test/desktop-inspections-page.test.js`, `test/desktop-intentions-page.test.js`: 실제 브라우저에서 두 화면의 크기, 검색, 필터, 메뉴, 범위 표, 대화 상자, 키, 적용과 되돌리기. Inspections는 Settings 창과 같은 층에서 시험한다.
- `test/desktop-inspection-problems.test.js`: 문제를 빼고 바꾸는 규칙. Code OSS처럼 대리 객체로 시험한다.
- `test/java-inspections-engine.test.js`: 실제 Java 엔진이 프로필을 읽고, 바뀌면 다시 검사하는지.
- `test/desktop-workbench.test.js`, `test/java-context-launch.test.js`, `test/desktop-keyboard-defaults.test.js`: 0.296.0에서 찾은 네 가지.

## 설치본 결과

CI 실행 49381047185(커밋 1df47484)의 설치본을 새 프로필로 띄우고, Java 시험 프로젝트와 데모 SQLite에서 눌러 보았다. 첫 설치본은 프로필이 없으면 확장이 켜지지 않아 버렸고, 이 설치본은 프로필이 있을 때와 없을 때 모두 켜진다.

- Inspections 페이지: 검색, 톱니 메뉴, 필터 메뉴, 심각도 목록이 Settings 창 위에 열린다. Escape는 메뉴만 닫는다.
- Java의 "Unused import"를 끄고 Apply를 누르면 경고가 사라지고 프로필 파일에 적힌다. 심각도를 Weak Warning으로 바꾸면 편집기와 Problems 창의 표시가 바뀐다. 프로필 파일을 밖에서 Error로 고치면 몇 초 안에 빨간 표시가 된다. 창을 다시 불러와도 그대로다.
- JSON, CSS, Markdown, TypeScript 파일의 경고도 프로필을 따른다. 꺼 둔 TypeScript의 "Unused import"는 나오지 않는다.
- Database 모드에서 SQL 파일의 WHERE 없는 DELETE가 경고로 나오고, 검사를 끄면 사라진다.
- Intentions 페이지에서 "Add Javadoc"을 끄면 Alt+Enter 목록에서 빠진다. Database 모드의 페이지는 DataGrip의 목록을 보인다.
- Project 트리에서 Shift+F10을 누르면 편집기의 파일이 실행되고, 메뉴 키는 트리의 메뉴를 연다.
- Run 창을 Window로 떼어 내고 Shift+Escape로 닫으면 묻지 않고 닫힌다.

찾은 문제와 남은 차이:

- Intentions 페이지가 열린 채 Settings의 검색칸에 쓰면 둘째 글자부터 페이지의 검색칸으로 들어간다. 0.298.0에서 고친다.
- Window로 떼어 낸 Run 창을 닫은 뒤 Alt+4로 열면 도킹된 채 열린다. 왼쪽 단추로 열면 창으로 열린다. 0.298.0에서 고친다.
- 데이터 소스의 콘솔에는 SQL 검사가 붙지 않는다. DataGrip은 콘솔에서도 검사한다.
