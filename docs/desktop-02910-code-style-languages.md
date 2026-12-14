# Desktop 0.291.0 Code Style 언어별 페이지

Editor › Code Style 아래에 원본의 언어별 페이지를 넣었다. IntelliJ IDEA 모드 18개, Database 모드 17개(SQL 방언 11개 포함)다.

## 원본 기록

- `orig-idea/code-style-0291`, `orig-dg/code-style-0291`: 두 원본에서 모든 페이지의 모든 탭을 열어 사진, 구성 요소, 옵션 트리와 표, 고를 수 있는 값을 기록했다.
- 원본에서 OK나 Apply는 누르지 않았다.

## 바꾼 것

- `desktop/workbench/rocketbrainCodeStyleLanguagePages.ts`(새 파일): 탭 77개의 옵션은 기록에서 만들었다. 미리 보기 코드는 새로 썼고 편집기의 색을 따른다.
- Tabs and Indents의 Use tab character, Tab size, Indent는 그 언어의 편집기 설정을 바꾼다(`[java]`의 `editor.tabSize` 등). Tab size를 바꿔도 Indent는 그대로다. 바뀐 표시와 Revert changes는 그 언어의 페이지에만 걸린다.
- JavaScript와 TypeScript의 Spaces, Wrapping and Braces, Punctuation, HTML의 Other, CSS의 Braces placement 가운데 Code OSS 서식기에 해당 설정이 있는 줄은 그 설정을 바꾼다. 설정 하나가 여러 줄을 맡으면 그 줄들이 함께 바뀐다.
- 옵션은 화살표 키로 옮기고 Left, Right로 접고 편다. Space는 고른 줄의 상자를 바꾼다.
- Arrangement는 원본의 규칙과 자리를 보인다. 고칠 수는 없다.
- SQL 방언 페이지는 General을 물려받은 상태로 보이고 링크가 General로 간다.
- 원본과 다르던 기본값을 맞췄다(`desktop/extension-profile.cjs`). JSON은 들여쓰기 2칸, Shell Script는 탭과 들여쓰기 2칸, JavaScript·TypeScript의 객체 중괄호 안에는 빈칸이 없고 따옴표는 큰따옴표, HTML은 긴 태그의 속성을 정렬해 줄을 바꾸고 빈 줄을 2개까지 남긴다.
- Java 서식기는 화면에 없는 파일에도 그 언어의 들여쓰기를 쓴다(`src/java/format-vscode.js`).

나머지 줄은 원본의 값을 보이되 흐리다.

## 시험

- `test/desktop-code-style-language-pages.test.js`: 설정이 있는 줄이 기록된 탭에 있는지, 언어별 저장, 물려받은 기본값, 한 페이지만 바뀐 것으로 표시되는지, 서식 설정과 미리 보기, 키보드, Arrangement, SQL 방언. 실제 브라우저에서 모든 탭의 이름이 잘리거나 겹치지 않는지.
- 탭을 모두 브라우저로 그려 원본 사진과 나란히 놓고 보았다.

## 설치본 결과

(설치본 확인 뒤에 적는다.)
