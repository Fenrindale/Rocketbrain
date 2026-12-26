# Desktop 0.497.0: 지우기 전에 찾아보는 Safe Delete

지금까지 Project 창에서 파일, 패키지, 폴더를 Safe Delete로 지우면 쓰이는 곳을 찾지 않고 바로 지웠다. 이제 클래스와 똑같이 먼저 찾고, 쓰이는 곳이 있으면 Conflicts Detected 창으로 보여 준 뒤에 묻는다.

## 하는 일

- **Safe Delete 창(Alt+Delete)**: 편집기의 창과 같다. `Search for usages and delete class "Calc"?`처럼 무엇을 지우는지 말하고, 클래스와 패키지에는 Search in comments and strings와 Search for text occurrences가, 다른 파일과 폴더에는 앞의 것만 있다. 두 선택 항목은 이제 실제로 동작한다.
- **Delete 창(Delete)**: 일반 파일에서도 Safe delete (with usage search)를 켤 수 있다. 폴더와 패키지가 섞이면 원본처럼 확인 질문만 나온다. 이 질문에는 사용처 검색이 없다.
- **클래스**: 지우는 파일 안의 최상위 클래스를 모두 찾는다. 다른 Java 파일의 코드에 이름이 나오는 클래스만 Java 엔진에 묻는다. 문서 주석의 `{@link Calc}`와 `@see Calc`도 사용처다. 엔진이 아무 곳도 대지 않은 파일이라도 import나 패키지로 보아 그 클래스를 쓰는 것이 분명하면 사용처에 넣는다. Kotlin, Groovy, Scala 파일은 글로만 본다. Kotlin 파일의 함수와 값도 찾고, Java가 그것을 부를 때 쓰는 `ToolsKt` 같은 이름도 찾는다.
- **설정 파일의 클래스**: XML의 값(`class="demo.Calc"`, `<servlet-class>`), `META-INF/services`, `.factories`, `.imports` 파일이 클래스나 패키지의 전체 이름을 대면 선택 항목과 상관없이 사용처다. 문장 속의 이름은 아니다.
- **패키지**: 그 패키지의 파일이 하나도 남지 않으면 `import demo.*;`와 module-info의 `exports`도 사용처다. 다른 소스 폴더에 같은 패키지가 남으면 아니다.
- **경로**: 다른 파일에 적힌 경로가 지우는 파일이나 폴더 안을 가리키면 선택 항목과 상관없이 사용처다. 그 파일이 있는 폴더, 프로젝트 폴더, 소스와 리소스 폴더에서 시작하는 경로를 풀어 본다. 같은 이름의 다른 파일을 가리키면 사용처가 아니다. TypeScript의 `./util.js`는 `util.ts`를 가리킨다. 확장자 없이 적은 것도 본다. 코드의 `"orders/list"`는 `orders/list.html`을, `"messages.orders"`와 `getBundle("messages")`는 `.properties` 파일을, 스크립트의 `@/util/money`, `~/util/money`, `@web/util/money`는 `util/money.ts`를 가리킨다. 폴더를 지우면 그 안의 `.properties` 파일도 이렇게 찾는다. 웹 주소(`https://…`)는 경로로 보지 않고 이름으로만 본다.
- **이름**: 선택 항목을 켜면 주석, 문자열, 다른 파일에 나오는 이름도 찾아 Non-code usages로 묶는다. 폴더 이름과 한 낱말짜리 패키지 이름은 따옴표나 태그 사이에 홀로 있을 때만 센다. 이름만 찾을 때는 대문자와 소문자를 가린다. `notes.txt를`, `Calc에서는`처럼 이름 뒤에 조사가 붙어도 찾는다.
- **Conflicts Detected**: 맨 위 단계에 원본처럼 쓰임의 종류(Class static member access, Usage in import 등)가 나온다. 파일과 폴더의 사용처는 폴더와 파일 단계로 나온다. 코드의 사용처가 먼저다.
- **Find 창의 Refactor**: 폴더도 폴더로 지운다. 누르면 한 번 더 찾고, 창에 없던 사용처가 생겼으면 그것만 묻는다.

## 지우지 않는 경우

- 검색을 멈추거나, 엔진이 답하지 않거나, 엔진이 색인을 마치지 못하면 아무것도 지우지 않고 까닭을 말한다. 찾지 않고 지우려면 Delete에서 Safe delete를 끈다.
- 멈춤은 엔진이 아직 켜지는 중이어도 바로 듣는다. 그 사이에 프로젝트가 닫혔으면 지우지 않는다.
- 읽지 못한 파일, 너무 큰 파일(16 MiB 초과), 따라가지 않은 링크, 100,000개를 넘는 파일이 있으면 "Usages may be missing"으로 시작하는 질문이 먼저 나온다. 이때는 이름이 보이지 않은 클래스도 모두 엔진에 묻는다.
- 링크와 정션은 따라가지 않는다. 고른 행이 링크이면 그 안은 찾지 않고, 그렇게 말한다.
- 찾는 동안이나 창이 떠 있는 동안 프로젝트의 파일이 바뀌었으면 지우기 전에 한 번 더 찾는다. 새 사용처가 있으면 그것만 다시 묻는다. 다시 찾는 동안에도 파일이 바뀌었으면 "Files of the project changed while they were searched."라고 말하고 지울지 묻는다. 파일이 끊임없이 바뀌는 프로젝트에서 찾기를 되풀이하지 않으려는 것이다. 실행 중인 프로그램이 쓰는 `.log` 파일이 늘어난 것은 바뀐 것으로 치지 않는다.
- 지울 파일에 저장하지 않은 글이 있으면 찾기 전과 지우기 바로 전에 저장한다. Undo가 마지막 글을 되살리게 하려는 것이다. 저장하지 못하면 지우지 않는다.
- 지우는 방법은 전과 같다. 파일은 Undo로 돌아오고(0.497.0 설치본에서는 Project 트리의 Ctrl+Z가 듣지 않는다. 다음 버전에서 고친다), 폴더는 Undo로 다 돌아오지 않을 수 있어 창이 그렇게 말한다. 전에는 폴더를 지우고 Undo하면 Code OSS가 그 자리에 빈 파일을 만들었다. 이제 폴더였다고 알려 주므로 빈 폴더가 생긴다. 안의 파일은 `files.enableTrash`가 켜져 있으면 휴지통에 있다.
- 찾는 동안 이름 바꾸기 같은 다른 변경을 부르면 아직 찾고 있다고 알린다. 잘라내기, 복사, 탐색기에서 열기처럼 파일을 바꾸지 않는 명령은 그대로 된다.

## 정한 것

- 창 제목은 Conflicts Detected로 두었다. 원본의 트리에서 쓰이는 클래스를 지웠을 때 이 제목이 나왔다. 파일, 패키지, 폴더에서는 원본을 보지 못해 같은 창을 쓴다. 편집기의 Safe Delete는 Usages Detected를 그대로 쓴다.
- 클래스 하나의 선택은 편집기의 Safe Delete와 함께 기억한다. 나머지는 따로 기억한다. 처음 값은 원본의 Delete 창을 따랐다. 클래스 하나는 주석을 끄고, 나머지는 모두 켠다.
- 폴더와 패키지의 Safe Delete 창에는 "Undo may not bring all of it back."을 넣었다. 원본에 없는 글이다.
- `.git`, `.idea`, `.gradle`, `node_modules` 같은 폴더와 소스 폴더 밖의 `target`, `build`, `out`, `bin`, `dist`는 찾지 않는다. Find Usages와 같다. 다만 `bin`과 `build`에 하위 폴더도 class 파일도 없으면 손으로 쓴 스크립트로 보고 읽는다. `.txt`, `.log`, `.csv`의 경로와 주석 속의 경로는 이름처럼 다룬다.
- UTF-8이 아닌 파일은 편집기의 인코딩 설정(`files.encoding`)으로 읽는다.
- 한 파일에서 경로와 파일 이름은 2,000곳까지만 찾는다.
- `./util`처럼 점으로 시작하는 확장자 없는 가져오기는 JavaScript, TypeScript, Vue, CSS, HTML, Markdown 파일에서만 본다. 폴더의 `index` 파일은 `./`이나 `..`만 적은 가져오기로도 찾는다.
- 점이 없는 확장자 없는 경로는 모든 파일에서 보되, 폴더 이름이 하나라도 함께 있어야 한다. 가리킬 수 있는 것은 스크립트, 스타일시트, HTML, JSP, FreeMarker, Handlebars, Mustache, `.properties` 파일이다. `messages.orders`처럼 점으로 이은 이름은 코드에서는 따옴표 안에 있을 때만 본다.
- 스크립트의 `@/`, `~/`, `@이름/`, `$이름/`이 어느 폴더인지는 빌드만 안다. 그래서 뒤의 경로로 찾는다. 뒤에 이름이 하나뿐이면 `@/`와 `~/`에서만, 같은 이름이 더 위에 없을 때 본다. `src` 바로 아래의 것이면 늘 본다.
- 소스 폴더 밖의 Java 파일은 엔진이 모를 수 있다. 그때는 글로만 찾고 그렇게 말한다. Database 모드에는 엔진이 없으므로 늘 글로 찾는다.
- Conflicts Detected는 500개까지, Find 창은 1,000개까지 보인다. 한 파일에서 쓰임과 낱말을 따로 500개까지 센다. 흔한 낱말이 많아도 뒤에 있는 실제 경로를 놓치지 않는다. 자르면 알림이 그렇게 말한다.

## 확인한 것

- `test/safe-delete-search.test.js`: 파일 목록과 링크, 글 읽기, 클래스 선언, Java와 다른 언어의 쓰임, 설정 파일, 경로, 확장자 없는 경로와 별칭, 이름, 조사가 붙은 이름, 같은 이름이 줄마다 있는 큰 파일.
- `test/safe-delete-flow.test.js`: 실제 파일로 파일·패키지·폴더·여러 행을 지우는 흐름, 멈춤과 실패, 답이 없는 엔진, 찾는 동안과 창이 떠 있는 동안의 변경, 닫힌 프로젝트, 링크, 저장하지 않은 글, 기억한 선택, Database 모드.
- `test/project-files.test.js`, `test/desktop-project-dialogs.test.js`: 창의 글과 배치.
- `test/safe-delete-engine.integration.test.js`: 0.495.0 후보에 든 실제 Java 엔진이 대는 곳과 글로 찾은 곳이 다섯 경우에서 모두 같다.
- 이 저장소(파일 6,700개, 글 82 MB)에서 한 번 찾는 데 바뀐 것을 보는 시간까지 14~20초가 걸렸다. 그 가운데 바뀐 것을 보는 데 3~5초가 든다. 다른 일이 함께 도는 PC에서 잰 값이다.

## 남은 것

- 쓰이는 일반 파일, 패키지, 폴더를 원본에서 Safe Delete로 지우는 모습은 아직 보지 못했다. 창 제목, 단계, 글이 다를 수 있다.
- 주 메뉴 Refactor ▸ Safe Delete…는 트리에 포커스가 있어도 편집기의 이름을 지운다. 트리에서는 Alt+Delete나 오른쪽 클릭 메뉴를 쓴다.
- `application.yml`과 `.properties`에 적힌 클래스 이름은 Search for text occurrences를 켰을 때만 찾는다.
- 확장자 없는 경로 가운데 찾지 못하는 것이 있다. 폴더 이름이 없는 화면 이름(`"list"`), 별칭이 폴더 이름과 다르고 뒤에 이름이 하나뿐인 것(`src/widgets/Button.tsx`를 가리키는 `@ui/Button`), 기본 이름만 적혀 있을 때의 `messages_ko.properties`이다. `tsconfig.json`의 경로 설정은 읽지 않는다.
- `/orders/list`가 화면 파일이 아니라 웹 주소여도 `orders/list.html`의 사용처로 나올 수 있다. 지우기 전에 한 번 더 묻는 쪽을 골랐다.
- 폴더를 지운 뒤의 Undo는 Code OSS의 소스에서만 확인했다. 앱에서는 아직 눌러 보지 않았다.
