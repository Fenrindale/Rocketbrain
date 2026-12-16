# Desktop 0.319.0 Hierarchy 창

Java에서 Ctrl+H, Ctrl+Alt+H, Ctrl+Shift+H가 IntelliJ IDEA처럼 Hierarchy 창을 연다. 클래스의 위와 아래, 메서드를 부르는 곳과 메서드가 부르는 것, 한 메서드를 나누어 갖는 클래스를 나무로 본다. 앞 버전까지는 VS Code의 작은 창이나 목록이었고 Method Hierarchy는 없었다.

## 원본 기록

IntelliJ IDEA 2026.3의 시험용 프로젝트에서 봤다. 기록은 `_local/qa-0319/observed-java.md`, 그림은 `orig-idea/pages-0319/`에 있다. Switcher의 목록은 DataGrip 2026.3에서도 읽었다.

## 바꾼 것

### Hierarchy 창

- 처음 자리는 오른쪽이고 단추는 Notifications 바로 아래에 있다. Database 모드에는 없다.
- Type Hierarchy(Ctrl+H)는 Object부터 고른 클래스까지와 그 아래를 보인다. 위쪽 단추로 Supertypes와 Subtypes로 바꾼다. 인터페이스는 Subtypes로 열린다.
- Call Hierarchy(Ctrl+Alt+H)는 부르는 곳부터 보이고 Callee로 바꿀 수 있다. 필드, 열거 상수, 생성자에서도 된다. 재정의한 메서드를 부르는 곳도 센다.
- Method Hierarchy(Ctrl+Shift+H)는 메서드를 처음 선언한 타입에서 시작한다. 선언한 클래스에 `+`, 물려받은 클래스에 `−`, 선언해야 하는 클래스에 `!`가 붙고, 선언하지 않은 것을 숨기는 단추가 있다.
- 도구 막대에 정렬, Scope(Production, Tests, All, This Class, This Module), Refresh, 한 번 눌러 열기, 모두 펴기와 접기, 탭 고정, 파일로 내보내기, 닫기가 있다.
- 새 계층은 고정하지 않은 탭을 바꾼다. 고정한 탭은 남는다.
- 두 번 누르기, Enter, F4가 소스로 간다. 부르는 곳의 행은 부른 자리로 간다. Shift+Enter는 오른쪽에 나누어 열고, Alt+F7은 그 행의 사용처를 찾는다. 같은 키를 나무에서 누르면 그 행이 새 기준이 된다.
- JDK와 라이브러리의 클래스도 행으로 나오고 열린다.

### 글자를 쳐서 찾기

- Git, Find, Build, Hierarchy 창과 여러 창의 나무에서 글자를 치면 맞는 행으로 간다. 위아래 화살표가 다음 것과 앞의 것으로 가고 Escape가 끝낸다. 도구 창 메뉴의 Speed Search도 같은 것을 연다.

### Switcher와 Recent Files

- 도구 창의 키를 원본의 규칙으로 정한다. Alt와 숫자인 단축키는 그 숫자, 나머지는 첫 글자, 글자가 겹치면 남은 숫자다. 행도 이 순서로 선다.
- Find, Build, Run 같은 창은 단추가 있을 때만 나온다. 앞 버전의 Switcher에는 Find와 Build가 없었다.

### 고친 것

- 표 옆 칸의 Value 탭에서 칸이 좁으면 톱니와 닫기 단추가 잘렸다.
- `this::first` 같은 메서드 참조에서 `::` 바로 뒤에 커서를 두고 Ctrl+B를 누르면 함수형 인터페이스의 메서드로 갔다. 이제 적힌 메서드로 간다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- 부르는 곳은 프로젝트의 것을 파일과 줄 순서로 먼저, 라이브러리의 것을 이름 순서로 다음에 놓는다. 원본의 순서에서는 규칙을 찾지 못했다.
- 라이브러리의 메서드는 펴 보기 전까지 화살표를 남긴다. 부르는 곳이 수천 군데일 수 있어 미리 묻지 않는다.
- Expand All은 프로젝트의 행만 편다.
- 내보내는 파일이 이미 있으면 Overwrite, Append, Cancel을 묻는다. 처음 경로는 프로젝트의 `hierarchy.txt`다.
- 창이 좁으면 도구 막대가 두 줄이 된다.
- 세 표시의 설명과 Object의 행에 나오는 글은 새로 썼다.

## 원본과 다른 점

- 행에 공개 범위의 표시와 Git 상태의 색이 없다. 추상 클래스와 예외의 아이콘도 따로 없다.
- 라이브러리 메서드의 매개변수 이름은 Java 엔진이 주는 글을 따른다.
- 오른쪽 클릭 메뉴에서 Refactor, Open In, Reformat Code, Optimize Imports, Delete, Local History, Git, Compare With, Diagrams가 꺼져 있다.
- Scope의 Configure…가 꺼져 있다.
- 한 번에 1,000행, 메서드 하나에서 부르는 것 400개까지 본다.
- Kotlin과 Groovy 파일에서는 시작하지 않는다.

## 시험

- `test/java-hierarchy.test.js`: 본문에서 읽는 이름과 호출, 타입과 메서드의 관계, 세 나무와 Scope, 여는 자리, 파일로 쓰기.
- `test/desktop-hierarchy-window.test.js`: 창, 화살표, 탭과 고정, 정렬과 거르기, 메뉴, 키, 내보내기 창, 글자를 쳐서 찾기.
- `test/desktop-workbench-switcher.test.js`: 두 원본에서 읽은 목록의 키.

## 설치본 결과

설치본 확인 전.
