# Desktop 0.281.0 Editor › Emmet › CSS, HTML, JSX

IntelliJ IDEA 모드 설정 창의 Editor › Emmet 아래에 원본의 세 페이지를 원본 순서(CSS, HTML, JSX)대로 넣었다. DataGrip에는 Emmet 페이지가 없다.

Code OSS의 Emmet 설정이 뒤에 있는 칸은 실제로 쓸 수 있고, 뒤에 아무것도 없는 칸은 원본의 처음 값을 보이고 비활성이다.

## 원본 기록

- `orig-idea/settings-emmet-{css,html,jsx}-0280.png`, `.json`, `orig-idea/emmet-{css,html,jsx}-combos-0280.json`
  - 설정 창 트리에서 Editor › Emmet 아래 세 페이지로 옮겨 기록했다. 어떤 칸도 바꾸지 않았고 Escape로 설정 창을 닫았다.
- 페이지는 x 265(폭 611px)에서 시작한다.
- 배치
  - HTML: 상자 넷(켜짐, 꺼짐, 켜짐, 꺼짐), BEM 머리말 아래 이름과 칸 셋(값 `__`, `_`, `-`), Filters enabled by default 머리말 아래 들여 쓴 상자 여섯(모두 꺼짐).
  - CSS: 상자 넷(켜짐, 꺼짐, 꺼짐, 켜짐), 그 아래 + − 도구가 있는 표. 열은 Property, -webkit, -moz, -ms, -o, -khtml이고 열 폭은 99px이다.
  - JSX: 켜진 상자 하나.

## 바꾼 것

- 실제 설정이 뒤에 있는 칸
  - Enable XML/HTML Emmet, Enable CSS Emmet, Enable JSX Emmet
    - 그 언어들이 `emmet.excludeLanguages`에 없으면 켜져 보인다. Code OSS의 Emmet은 Tab 펼치기와 자동 완성 모두 이 목록을 본다.
    - 상자를 끄면 언어를 목록에 더하고, 다시 켜면 뺀다. 한 번 끄고 다시 켜면 Apply할 것이 남지 않는다.
    - HTML은 html, xml, xsl, CSS는 css, scss, sass, less, stylus, JSX는 javascriptreact, typescriptreact다.
  - BEM의 Element separator in class names:와 Modifier separator in class names:
    - `emmet.preferences`의 `bem.elementSeparator`, `bem.modifierSeparator`다.
    - Emmet의 기본값(`__`, `_`)으로 되돌리면 그 속성을 지워서 Apply할 것이 남지 않는다.
  - Filters enabled by default의 Comment tags와 BEM
    - `emmet.syntaxProfiles`의 html 프로필 `filters`에 든 `c`와 `bem`이다. Code OSS의 Emmet은 이 두 이름만 기본 필터로 읽는다.
    - 프로필이 `"xhtml"` 같은 이름으로 쓰여 있으면 같은 뜻의 설정(`self_closing_tag: "xhtml"`)으로 바꿔 필터를 더한다. 프로필의 다른 설정은 그대로 둔다.
- 비활성 칸
  - HTML의 abbreviation preview, URL recognition, edit point, Short element prefix:, XSL tuning, Escape, Single line, Trim line markers
  - CSS의 fuzzy search, unknown properties, vendor prefixes 상자와 표
  - CSS 표: Rocketbrain에 든 Emmet은 자기 규칙으로 접두어를 붙이고 속성별 목록을 읽지 않는다. 그래서 표에 줄이 없고 가운데에 Rocketbrain의 말로 그 사실을 적는다.
- 위치
  - BEM의 세 칸은 원본보다 10px 오른쪽에서 시작한다. 이름이 Rocketbrain의 글꼴에서 그만큼 넓어서, 원본 자리에 두면 이름이 잘린다.
- 공통 줄 부품
  - 상자가 목록이나 객체 설정을 맡을 때 켜짐 여부와 바뀐 값을 스스로 정할 수 있다.
  - 이름 칸은 바꿀 때 지금 값을 함께 받아서, 두 칸이 한 객체 설정을 나눠 쓸 수 있다.

## 0.280.0 설치본에서 찾은 차이 고침

- Language Injections의 개수 글
  - 원본은 표 아래 오른쪽 끝에 개수를 쓰는데, 설치본에서는 왼쪽에 있었다.
  - 글 상자는 오른쪽 정렬이었지만 flex 배치여서 글이 움직이지 않았다. 가운데 정렬 글처럼 flex 배치에서도 끝으로 보내게 고쳤다.
  - 레이아웃 시험이 오른쪽 끝에 둔 글이 끝나는 곳도 잰다. 두 원본 모두 페이지 오른쪽 끝 1px 안에서 글이 끝난다.

## 시험

- `test/desktop-workbench-editor-pages.test.js`
  - HTML: 상자와 칸의 처음 값과 비활성, 상자를 두 번 누르거나 칸을 기본값으로 되돌리면 쓸 것이 없는 것, 언어 목록·필터·BEM 구분자가 쓰이는 값
  - HTML: 이름으로 쓴 XHTML 프로필에 필터를 더할 때 뜻이 유지되는 것, 이미 있는 필터를 읽고 끄면 다른 프로필 설정만 남는 것
  - CSS와 JSX: 상자가 언어를 목록에 넣고 빼는 것, CSS 표의 열 이름과 빈 표, 비활성 도구
- `test/settings-editor-general-layout.test.js`
  - 세 페이지의 줄 위치를 원본 기록과 1.5px 안에서 맞춘다(BEM 칸은 위의 10px 차이를 적어 둔다).
- 트리 순서 시험에 세 페이지를 더했다.
- `test/settings-editor-general-layout.test.js`: Language Injections의 개수 글이 두 모드에서 페이지 오른쪽 끝에서 끝나는 것

## 설치본 결과

CI 실행 49151068344의 설치 파일(SHA-256 34ab3831bf0d5758977892055836cf692ee8c62ebbc7265d0c89ab686ba3353d)을 따로 떨어진 폴더에 설치해 검사했다. 제품 0.281.0, 확장 0.305.140이다.

- 위치
  - 레이아웃 시험과 같은 방법으로 재어 원본 기록과 비교했다.
  - IntelliJ IDEA 모드: Emmet › HTML 30/30, CSS 19/19, JSX 2/2가 1.5px 안이다.
  - 세 페이지 모두 잘린 글자가 없다. BEM 칸 이름도 다 보인다.
- 트리
  - IntelliJ IDEA 모드에서 Emmet을 펼치면 CSS, HTML, JSX 순서로 나온다.
  - DataGrip 모드에는 Emmet 페이지가 없다.
- 칸
  - CSS: Enable CSS Emmet만 켜져 있고 쓸 수 있다. 나머지 상자 셋과 표, 도구는 비활성이고, 표 가운데에 빈 목록 글이 있다.
  - HTML: Enable XML/HTML Emmet, Comment tags, BEM 상자와 두 구분자 칸만 쓸 수 있다.
- 실제 설정
  - HTML 페이지에서 Enable XML/HTML Emmet을 끄고, Comment tags와 BEM을 켜고, Element separator를 `--`로 바꾼 뒤 Apply했다.
  - `emmet.excludeLanguages`는 markdown, html, xml, xsl이 되고, `emmet.syntaxProfiles`의 html 필터는 `c,bem`, `emmet.preferences`의 `bem.elementSeparator`는 `--`가 되었다.
  - 그 상태에서 index.html에 `ul>li*2`를 쓰고 Tab을 누르자 약어가 펼쳐지지 않았다.
  - 같은 칸들을 처음 값으로 되돌려 Apply하자 세 설정이 기본값(markdown만 든 목록, 빈 객체 둘)으로 돌아왔고, Tab이 다시 `<ul>`과 `<li></li>` 두 줄로 펼쳤다.
- Language Injections의 개수 글(0.280.0 설치본에서 찾은 차이)
  - IntelliJ IDEA 모드 21/21, DataGrip 모드 21/21이 1.5px 안이다.
  - 글이 IntelliJ IDEA 모드에서 1059, DataGrip 모드에서 1065에서 끝난다. 두 곳 모두 표의 오른쪽 끝이다.
- 차이: 찾지 못했다.

## 남은 차이

- CSS 표의 속성별 접두어 목록은 없다.
- 설치본에서 위치, 상자와 칸이 쓰는 설정, 상자를 끈 언어에서 Tab 펼치기가 멈추는 것을 확인해야 한다.
