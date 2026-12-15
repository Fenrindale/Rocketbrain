# Desktop 0.307.0 Find in Files와 Find 도구 창

Find in Files(Ctrl+Shift+F)와 Replace in Files(Ctrl+Shift+R)가 IntelliJ IDEA와 DataGrip의 창을 따른다. 결과는 Code OSS의 검색 보기 대신 아래쪽 Find 도구 창에 모인다. 전에는 글자와 조건을 받아 Code OSS의 검색 보기로 넘기기만 했다.

## 원본 기록

두 원본 2026.3에서 시험용 프로젝트를 열고 창마다 화면과 부품 목록을 남겼다. 기록은 `orig-idea/pages-0307/`에 있다.

- 창의 머리: 제목, 찾은 개수, File mask와 그 목록, 필터(Anywhere, In comments 등), 핀, Open results in new tab.
- 찾을 곳: In Project, Module, Directory, Scope. DataGrip에는 Module이 없다.
- 결과 목록(24px 줄), 고른 파일의 편집기, 아래 줄의 Ctrl+Enter 안내와 Open in Find Window. Replace에는 Replace All과 Replace가 더 있다.
- Find 도구 창: 검색마다 탭 하나, Targets 줄과 묶인 결과 트리, 왼쪽 도구 막대, 오른쪽 미리 보기, 행 메뉴, Group By 목록.
- 크기: Find 630x578, Replace 630x646, DataGrip은 556 너비.

원본에서 Replace와 Replace All은 누르지 않았다. 그래서 Replace All이 묻는 확인 창의 문구와 배치는 원본과 비교하지 못했다.

## 바꾼 것

- `desktop/workbench/rocketbrainFindWindow.ts`: 창과 도구 창을 그린다.
- `desktop/workbench/rocketbrainFindConnect.ts`: Code OSS의 글자 검색, 편집기, 파일과 잇는다. 주석과 문자열 필터, 파일 마스크, 바꾸기가 여기에 있다.
- `src/find-in-files-vscode.js`: 모듈, 범위 목록, 범위의 파일, 파일이 속한 모듈과 패키지를 답한다.
- 키: 트리와 편집기의 Ctrl+Shift+F·Ctrl+Shift+R, Find 도구 창의 Alt+3, Ctrl+F5(다시 찾기), Ctrl+Alt+↑·↓(앞뒤 결과).
- Project 보기와 Files 보기의 폴더 메뉴에서 Find in Files…와 Replace in Files…가 켜졌다. 고른 폴더가 Directory에 들어간다.
- 프로젝트의 설정 파일(.idea, *.iml)은 원본처럼 검색에서 빠진다. Find 도구 창은 빠진 것이 있으면 알리고, Include them으로 넣을 수 있다.
- Java의 Find Usages 결과도 같은 도구 창에 나온다. Search Everywhere의 Open in Find Tool Window는 이 창을 연다.
- Conflicts Detected의 Open in Find Window가 켜졌다. 원본처럼 Conflicts와 Safe Delete Conflicts 두 탭이 열리고, 뒤의 탭에서 Rerun Safe Delete, Refactor, Cancel을 누를 수 있다.
- 트리에서 Ctrl+클릭이나 Shift+화살표로 고른 행들이 그대로 남는다. Code OSS의 목록은 고른 행 하나를 다시 그리면 그 아래 선택을 잊어서, 두 파일을 골라도 하나가 되었다(`desktop/tree-key-selection.cjs`).
- 마지막에 찾은 곳과 파일 마스크는 모드마다 따로 남는다. Database 모드에서 찾은 뒤 Java 모드의 창을 열어도 In Project에서 시작한다.
- 클래스 하나를 F5로 복사하는 창과 DataGrip의 Copy 창을 원본 배치(왼쪽 이름표, 대상 폴더, 아래 줄의 Open in editor)로 바꿨다. 클래스를 다른 소스 루트로 복사할 수 있다.

## 원본과 다른 점

- All Places, Project and Libraries, Class Hierarchy와 DataGrip의 Git 관련 범위, 최근 파일 범위는 자리만 있고 꺼져 있다.
- 주석과 문자열 필터는 파일 확장자별로 글을 읽어 가른다. 정규식 리터럴이나 템플릿 안의 식은 원본처럼 나누지 못한다.
- 원본은 테스트 소스의 줄을 초록 바탕으로 칠한다. 여기서는 칠하지 않는다.
- Copy Class의 패키지 고르기 단추(…)는 꺼져 있고, 대상 폴더는 패키지를 뺀 소스 루트로 나온다.
- Conflicts Detected에서 연 Conflicts 탭의 행에는 설명 대신 그 줄의 코드가 나온다.

## 확인

- `node --test test/desktop-find-window.test.js`
- `node --test test/tree-key-selection.test.js`
- `node --test test/find-in-files.test.js test/java-usage-results-view.test.js`
- `node --test test/desktop-project-dialogs.test.js test/java-copy-class.test.js`
- `node --test test/desktop-keyboard-defaults.test.js test/desktop-workbench.test.js`

## 설치본 결과

(설치본을 확인한 뒤에 쓴다.)
