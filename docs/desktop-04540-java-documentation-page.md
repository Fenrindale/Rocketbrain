# Desktop 0.454.0: Java 이름의 문서 창

Java 이름에서 Ctrl+Q를 누르면 IntelliJ IDEA처럼 꾸민 문서가 나온다. 맨 위에 그 이름이 들어 있는 클래스나 패키지, 그 아래에 선언, 설명, Params나 Returns 같은 표, 모듈 이름이 차례로 놓인다. 0.453.0까지는 Java 엔진이 준 글을 편집기의 설명 창에 그대로 보여 주었고, 도구 창에는 꾸미지 않은 글로 나왔다.

문서 안의 이름은 링크다. 누르면 같은 창에서 그 이름의 문서로 바뀌고, 왼쪽과 오른쪽 화살표로 오간다. 작은 창과 Documentation 도구 창이 같은 내용을 보여 준다.

## 원본에서 본 것

IntelliJ IDEA 2026.3(ps-observe)에서 2026-12-22에 보았다. 임시 파일 세 개를 만들어 Ctrl+Q를 90번 넘게 누르고 내용을 저장한 뒤 파일을 지웠다.

- 작은 창은 캐럿이 있는 줄 바로 아래에 뜨고, 왼쪽 끝이 캐럿과 같다. 이름 안에서 캐럿을 옮기면 창도 그만큼 옮겨 간다. 너비는 314~528픽셀, 높이는 500픽셀까지이고 넘치면 스크롤한다.
- 첫 Ctrl+Q부터 포커스가 작은 창 안에 있다. 한 번 더 누르면 도구 창이 열리고 포커스는 편집기로 돌아온다.
- 순서는 소유자, 선언, 가로줄, 설명, 태그 표, 모듈이다. 지역 변수와 매개변수에는 소유자가 없다. 설명이 없으면 가로줄도 없다. JDK와 라이브러리의 이름은 모듈 자리에 `< 20 >`처럼 JDK나 라이브러리 이름이 나온다. 패키지 페이지에는 이 줄이 없다.
- 선언: 매개변수가 있으면 한 줄에 하나씩 쓰고 `)`는 따로 둔다. `throws`, `extends`, `implements`도 새 줄에서 시작한다. `implements`가 네 개 이상이면 한 줄에 하나씩 맞춰 쓴다. `synchronized`와 `default`는 나오지 않고, 어노테이션은 @Documented가 붙은 것만 나온다.
- 필드와 지역 변수에는 처음 값이 나온다. 여러 줄이면 첫 줄과 `...`이고, 전체가 80자를 넘으면 값이 다음 줄로 간다. 상수의 값이 식이면 계산한 값이 뒤에 붙는다.
- 메서드의 표는 Deprecated, From class나 From interface, Overrides나 Specified by, Params, Type parameters, Returns, Throws, Since, Version, Author, API Note, Implementation Requirements, Implementation Note, See Also 순서다. 클래스와 필드는 순서가 조금 다르다. 설명이 없는 메서드는 위 메서드의 설명을 가져온다.
- 링크를 누르면 같은 창에서 바뀐다. Left와 Ctrl+Alt+Left로 돌아가고 Right와 Ctrl+Alt+Right로 다시 간다. More 메뉴의 Back과 Forward는 갈 곳이 있을 때만 켜진다.
- 패키지 이름에서는 그 패키지의 클래스 목록이 나온다. `this`, `super`, `var`에서는 창이 뜨지 않는다. 모르는 이름에서는 "No documentation found."가 나온다.
- 도구 창의 페이지에서 Escape를 누르면 포커스가 편집기로 돌아간다.

## 바뀐 것

- src/java/doc-comment.js(새 파일): 문서 주석의 HTML과 태그를 읽는다.
- src/java/documentation-page.js(새 파일): 소유자, 선언, 설명, 표를 원본의 순서로 만든다.
- src/java/documentation-lookup-vscode.js(새 파일): 이름이 선언된 곳, 덮어쓴 메서드, 변수의 타입, 상수의 값을 Java 엔진에 묻는다. JDK와 라이브러리의 소스도 읽는다.
- src/documentation-html.js(새 파일): 도구 창의 페이지를 그린다. 글은 모두 이스케이프하고, 링크에는 번호만 둔다.
- desktop/workbench/rocketbrainJavaDocumentation.ts(새 파일): Ctrl+Q의 작은 창과 링크, 앞뒤 이동.
- desktop/workbench/rocketbrainToolWindowLayouts.ts: Database Explorer의 작은 창에서 틀을 떼어 두 창이 함께 쓴다.
- src/java/code-information-vscode.js: Java 문서의 Ctrl+Q, 도구 창, 캐럿과 마우스를 따라가는 탭이 새 페이지를 쓴다. JDK와 라이브러리의 소스에서도 된다. Kotlin은 전과 같다.

## 원본과 다른 점과 내가 정한 것

원본에서 저장한 페이지 94개와 실행 중인 앱이 만든 페이지를 글자와 링크까지 비교했다. 75개가 같았다. 나머지 19개는 다음 때문이다.

- 원본은 @NotNull, @Nullable, @Contract처럼 스스로 추론한 어노테이션을 선언에 붙이고 도움말 링크를 단다. 우리에게는 그 추론이 없다.
- 주석 안의 `<a href="#이름">` 같은 상대 링크는 원본에서 링크이고 우리는 글로만 보여 준다.
- 없는 이름을 가리키는 {@link}는 원본에서 글이다. 우리는 링크로 두고, 누르면 "No documentation found."가 나온다.
- `? extends Spot<String>` 타입의 변수에는 타입 이름의 링크가 없고, 처음 값 안의 이름에도 링크가 없다.
- 나머지는 빈칸과 줄 나눔, 그리고 비교에 쓴 두 프로젝트의 파일이 달라서 생긴 차이다.

이 밖에 정한 것:

- 이름 위에 마우스를 올릴 때 뜨는 창은 아직 전과 같은 설명 창이다. 원본은 여기서도 같은 문서 창을 띄운다. 도구 창이 소스를 따라가는 동안에는 새 페이지가 도구 창에 나온다.
- 도구 창의 페이지에서는 소유자 앞의 아이콘을 글자가 든 작은 동그라미로 그린다. 작은 창은 편집기의 아이콘을 쓴다.
- Java 엔진이 답하는 동안에는 상태 막대에만 표시한다.

## 0.453.0 설치본에서 고친 것

- 도구 창의 페이지에 포커스가 있을 때 Escape를 누르면 편집기로 돌아간다. 두 모드가 같다.
- 글꼴 크기와 체크 표시가 설정을 다 쓴 뒤에야 바뀌어 1초쯤 늦을 때가 있었다. 이제 누르는 순간 바뀐다. 페이지를 다시 그리지 않아 스크롤 자리도 남는다.
- 데이터 표 값 창의 More에서 연 글꼴 크기 창이 마우스가 표 밖에서 마지막에 있던 자리에 떴다. 이제 누른 자리에 뜬다.
- DataGrip 모드의 도구 창이 데이터 소스와 표의 문서를 꾸미지 않은 글로 보여 주었다. 이제 작은 창처럼 굵은 이름표와 코드 상자로 나온다. SQL 분석이 만드는 MySQL 문서와 데이터 표의 값은 전과 같다.

## 시험

- test/java-documentation-page.test.js: 메서드, 클래스, 필드, 상수, 지역 변수, 매개변수, 패키지의 페이지와 덮어쓴 메서드의 설명, 도구 창의 HTML.
- test/desktop-java-documentation.test.js: 작은 창의 자리와 순서, 링크, 앞뒤 이동, More 메뉴, Ctrl+Q와 Escape.
- test/code-information-popup.test.js, test/sql-documentation.test.js: Ctrl+Q와 도구 창의 페이지, 링크, Escape, 글꼴 크기.
- test/desktop-documentation-options.test.js, test/results.test.js: 글꼴 크기 창의 자리와 바로 바뀌는 표시.

## 설치본 결과

0.454.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Java 모드(qa-0306/again에 둔 예제 Docs.java, 확인 뒤 지움): 클래스 이름에서 Ctrl+Q를 누르자 패키지, 선언, 굵은 글자와 목록이 있는 설명, 코드 조각, Since·See Also·Version·Author·Type parameters 표가 있는 작은 창이 떴다. 링크를 누르면 메서드의 페이지로 바뀌었고 왼쪽·오른쪽 화살표로 오갔다. Escape를 누르면 닫히고 포커스가 편집기로 돌아왔다.
- 두 번째 Ctrl+Q는 같은 페이지를 오른쪽 Documentation 도구 창에 열었다. 도구 창 안의 링크, Ctrl+Alt+왼쪽·오른쪽 화살표, 머리글의 뒤로·앞으로 버튼이 동작했다. 페이지에 포커스가 있을 때 Escape를 누르면 편집기로 돌아왔다.
- 도구 창이 소스를 따라가는 동안 캐럿을 옮기자 페이지가 그 이름으로 바뀌었다. 필드 `plain`, `String.trim()`, `java.util.List`의 페이지가 나왔고, JDK 클래스는 JDK의 소스 주석에서 읽었다.
- Adjust Font Size…의 창은 누른 자리에 떴고, 화살표 키를 누르는 순간 글자 크기가 바뀌었다. 데이터 표 값 창의 More에서 열었을 때도 누른 자리에 떴고, 값 창의 글자가 바로 바뀌었다. 크기는 처음 값으로 돌려 두었다.
- DataGrip 모드(qa-0403/dg): SQLite 콘솔과 Database Explorer에서 연 표의 페이지가 도구 창에서도 굵은 이름표와 코드 상자로 나왔다. 페이지에서 Escape를 누르면 편집기로 돌아왔다.
- 원본과 다른 점: 내용이 긴 작은 창의 스크롤 막대가 밝은 색의 기본 모양이고, More 버튼이 그 밑에 가려진다. 0.456.0에서 고친다.
- 원본과 다른 점: 탭이 하나뿐인 도구 창에 포커스가 있을 때 Alt+왼쪽·오른쪽 화살표를 누르면 편집기 탭이 바뀐다. 원본에서는 아무 일도 없다. 전부터 있던 차이이고 0.456.0에서 고친다.
- 메인 메뉴의 켜진 행이 0.453.0보다 하나 많다. Window ▸ Active Tool Window ▸ Close Active Tab인데, 셀 때 마지막에 쓴 도구 창이 달라서 생긴 차이다. 새로 만든 행은 없다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 255개(꺼짐 62)다. 두 모드를 합친 켜진 행은 676개로, 원본 메뉴 행 841개의 80.4%다.
