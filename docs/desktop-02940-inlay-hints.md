# Desktop 0.294.0 Inlay Hints와 작성자 열

Java 코드의 선언 옆에 사용 수, 구현 수, 작성자를 보이고, 줄마다 누가 썼는지 왼쪽 열에 보인다. Editor › Inlay Hints에서 이 힌트들을 켜고 끈다. 0.293.0에서 찾은 빌드 파일 없는 폴더의 문제도 고쳤다.

## 원본 기록

IntelliJ IDEA와 DataGrip 2026.3을 숨긴 데스크톱에서 관찰했다. 설정 창은 모두 Escape로 닫았다.

- `orig-idea/pages-0292/hints`, `orig-dg/pages-0292/hints`: Inlay Hints의 줄(IDEA 99개, DataGrip 18개), 줄마다 나오는 옵션과 예제. `pages-0293`에는 상자를 눌렀을 때의 변화.
- `orig-idea/pages-0293`의 `code-vision*`, `cv-*`, `an-*`, `vw-*`, `gm-*`: Git 커밋이 있는 시험 프로젝트(클래스, 인터페이스, 열거형, 레코드, 익명 클래스, 람다)의 Code vision, 작성자 열, 두 메뉴와 팝업. `pages-0294`에는 그 뒤에 더 본 장면 몇 개.

Code vision

- 선언의 첫 줄에 붙는다. 주석보다 뒤, 애너테이션이 있으면 애너테이션 줄이다. 한 줄에 하나만 나온다.
- 사용 수는 import와 Javadoc의 참조도 센다. 메서드는 재정의 관계에 있는 메서드들의 사용을 합친 수를 저마다 보인다. 라이브러리의 메서드를 재정의한 메서드는 사용 수가 없다.
- 쓰이지 않는 `main`과 그 클래스, `@Deprecated`가 붙은 선언은 "no usages"를 보이지 않는다.
- 인터페이스는 implementations, 클래스는 inheritors, 본문 없는 메서드는 implementations, 본문 있는 메서드는 overrides로 쓴다. 람다와 메서드 참조는 세지 않는다. 열거형, 레코드, 애너테이션은 이 항목이 없다.
- 작성자는 그 선언의 줄을 가장 많이 쓴 사람이고, 다른 사람이 있으면 +수가 붙는다. 커밋하지 않은 코드는 `new *`다. 필드와 열거형 상수에는 없다.
- TypeScript와 JavaScript는 수 대신 Show usages를 보인다.
- 사용 수를 누르면 사용 팝업, 구현 수를 누르면 구현 고르기 팝업(하나면 바로 이동), 작성자를 누르면 작성자 열이 열린다. 오른쪽 클릭 메뉴는 Hide 두 줄과 Configure…다.

작성자 열

- 날짜와 성을 보이고, 새 커밋일수록 진한 파란색이다. 포인터를 올리면 같은 커밋의 줄이 밝아지고 커밋 설명이 뜬다. 누르면 Git Log에서 그 커밋을 연다.
- 메뉴는 Close Annotations, Show Diff, View, Copy Revision Number, Annotate Revision, Annotate Previous Revision, Show in File History, Options다. View에서 Revision, Date, Author, Commit number와 색, 이름 방식을 바꾼다.
- Annotate Revision은 그 커밋의 파일을 `Shape.java (e51bf808)` 탭으로 열고, 줄의 그때 자리에 커서를 둔다.
- 열은 탭마다 따로 남는다.

거터 메뉴

- 포인터가 줄 위에 있으면 IDEA의 거터 메뉴는 Add Breakpoint, Add Conditional Breakpoint…, Add Logging Breakpoint…로 시작한다. 빈 줄, package, import 줄에는 없다. Git 프로젝트에서는 Annotate with Git Blame이 그다음이다. 이전 기록(`original-context-menus-20261210.md`)의 이 부분을 고쳐 적었다.

## 바꾼 것

- `src/code-vision.js`, `src/code-vision-vscode.js`: 선언 고르기, 문구, 사용과 구현 세기, `git blame` 읽기.
- `desktop/workbench/rocketbrainCodeVision.ts`: 줄 끝이나 줄 위에 그리기, 메뉴, 구현 고르기 팝업, 작성자 열.
- `desktop/workbench/rocketbrainInlayHintsPage.ts`: 두 모드의 Inlay Hints 페이지. 바꾼 값만 `rocketbrain.editor.inlayHints`에 저장한다. JavaScript, TypeScript, SQL, 코드 렌즈의 줄은 원래 있는 설정을 바꾼다.
- `src/java/code-hints.js`: 매개변수 이름 힌트가 원본의 규칙과 제외 목록을 따른다. 메서드 사슬의 타입을 줄마다 보인다. 옛 설정 `rocketbrain.editor.javaHints`, `kotlinHints`와 Configure Code Hints 명령을 없앴다.
- 매개변수 이름 힌트를 오른쪽 클릭하면 그 메서드를 제외 목록에 넣거나 힌트를 끌 수 있다.

0.293.0에서 찾은 문제

- 빌드 파일이 없는 폴더에서 `src/main/java`와 `src/test/java`를 처음부터 소스 폴더로 잡는다.
- 같은 폴더에서 엔진의 컴파일 폴더를 라이브러리로 보이지 않고, JAR도 만든다.
- 엔진이 프로젝트 루트에 `.project`, `.classpath`, `.settings`를 만들지 않는다.

첫 설치본에서 찾은 문제

- Java 파일에 중단점을 걸 수 없었다. 거터 클릭, 거터 메뉴, Ctrl+F8이 모두 그랬다. 중단점을 걸 수 있는 언어 목록에 Java와 Python이 빠져 있었다. 목록에 넣고, 디버거가 있는 언어가 빠지면 실패하는 시험을 더했다.

## 원본과 다른 점

- Rename, Related problems, Java Configuration, Kotlin Script, Change signature와 Groovy, Dockerfile, XML, YAML의 줄은 Rocketbrain에 그 힌트가 없어 원본의 표시로 흐리다. DataGrip 쪽은 INSERT 값과 LSP Code Lens만 바꿀 수 있다.
- JavaScript와 TypeScript의 매개변수 이름은 설정 하나라서, 리터럴을 끄면 나머지도 꺼진다. 제외 목록은 Java에만 있다.
- 매개변수 힌트 메뉴의 Show Parameter Name Hints on Completion과 작성자 열의 Show in File History는 흐리다.
- 설명과 예제는 원본 것을 옮기지 않고 새로 썼으며, 예제에 색을 입히지 않는다.
- 구현한 메서드와 구현된 메서드의 거터 아이콘은 아직 없다.

## 시험

- `test/code-vision.test.js`: 여러 종류의 선언에 대한 규칙, 실제 Git 저장소의 `blame`, 사용과 구현 세기.
- `test/desktop-code-vision.test.js`: 실제 브라우저에서 줄 끝과 줄 위의 자리, 클릭과 메뉴, 작성자 열과 탭 전환, Annotate Revision, 거터 메뉴.
- `test/desktop-inlay-hints-page.test.js`: 줄과 처음 값, 묶음 상자, 키, 제외 목록 창, 두 모드.
- `test/code-hints.test.js`: 힌트 규칙. 실제 Eclipse JDT 서버로도 돌렸다.
- `test/java-source-root-start.test.js`: 빌드 파일 없는 폴더의 소스 폴더.

## 설치본 결과

(설치본 확인 뒤에 적는다.)
