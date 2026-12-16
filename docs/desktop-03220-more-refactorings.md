# Desktop 0.322.0 메서드의 리팩터링, Rename File, Rearrange Code

Make Static, Convert To Instance Method, Invert Boolean이 IntelliJ IDEA의 창으로 움직인다. Rename File은 열린 파일의 이름을, Rearrange Code는 클래스 안의 순서를 바꾼다.

## 원본 기록

IntelliJ IDEA 2026.3의 시험용 프로젝트에 직접 만든 클래스를 두고 봤다. 리팩터링 창은 열고 취소했다. Rearrange Code는 클래스 여섯 개에서 실행해 결과를 비교했다. 기록은 `_local/qa-0322/observed.md`, 그림은 `orig-idea/pages-0320`에 있다. 다음은 원본에서 보지 못했다.

- 다른 메서드를 재정의했거나 다른 메서드가 재정의한 메서드에서 세 리팩터링이 묻는 것
- 문제가 있을 때의 창

## 바꾼 것

### Make Static

- 메서드가 객체의 필드나 메서드를 쓰면 객체를 매개변수로 받을지, 쓰는 필드를 하나씩 받을지 고른다. 매개변수의 이름도 고친다.
- 아무것도 쓰지 않으면 작은 창이 부르는 곳을 클래스 이름으로 바꿀지 묻는다.
- 원래 메서드를 남기고 새 메서드를 부르게 할 수 있다.
- 부르는 곳, 메서드 참조, 하위 클래스의 호출을 함께 고친다.

### Convert To Instance Method

- 객체가 될 매개변수나 `this`를 목록에서 고르고 공개 범위를 정한다. 매개변수의 클래스로 메서드가 옮겨 가고 부르는 곳이 바뀐다.

### Invert Boolean

- boolean을 주는 메서드와 boolean 필드, 매개변수, 지역 변수에 새 이름을 준다. 값과 쓰이는 자리가 모두 반대로 바뀌고, `!!` 같은 겹친 부정은 남기지 않는다.

### Rename File

- 주 메뉴 Refactor, 편집기 탭과 Project 트리의 메뉴에서 열린다. 확장자까지 파일 이름 전체를 고친다.
- Java 파일에서 파일과 이름이 같은 클래스는 이름이 함께 바뀌고 사용처도 바뀐다.

### Rearrange Code

- Code 메뉴에 있다. Code Style › Java › Arrangement에 있는 순서대로 필드, 초기화 블록, 생성자, 메서드, 타입을 늘어놓는다. setter는 getter 뒤로 온다.
- 다른 필드를 읽는 필드는 그 필드보다 앞으로 가지 않는다.
- 선택한 글이 있으면 그 안의 멤버만 정리한다.
- Reformat File 창의 Rearrange code와 Tools › Actions on Save의 Rearrange code도 켜졌다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- 재정의 관계가 있는 메서드는 Make Static으로 바꾸지 않고 이유를 알린다. Invert Boolean은 기반 메서드부터 계층 전체를 함께 바꾸고, 기반 메서드가 라이브러리에 있으면 바꾸지 않는다.
- 바꾼 뒤 컴파일되지 않을 자리가 있으면 먼저 보이고 계속할지 묻는다.
- 다른 메서드를 재정의한 메서드의 매개변수는 뒤집지 않는다.
- 안내와 오류의 글은 새로 썼다.

## 원본과 다른 점

- Make Static은 메서드에서만 된다. 안쪽 클래스는 아직 안 된다.
- 원래 메서드를 남기면 문서 주석은 새 메서드로 간다.
- 인터페이스의 메서드를 대신하는 메서드 참조가 아주 많으면(2,000개 넘게) 모두 보지 못했다고 알린다.
- Rename File의 Search for references, Search in comments and strings, Scope, Preview는 꺼져 있다.
- Rearrange Code에서 따로 서 있는 주석은 바로 뒤의 멤버를 따라간다. 원본은 그 주석을 가끔 다른 멤버 앞에 놓는다.
- 원본은 생성자 앞의 빈 줄을 빠뜨릴 때가 있다. 여기서는 한 줄을 둔다.
- 순서를 정하는 규칙은 고칠 수 없다. 원본의 기본 규칙만 쓴다.
- Reformat File에서 바뀐 줄만 고르면 Rearrange code를 실행하지 않는다.
- Type Migration, Use Interface Where Possible, Extract Delegate, Parameter Object, Functional Parameter는 아직 없다.

## 시험

- `test/java-method-refactorings.test.js`: 세 리팩터링의 창과 바뀐 글.
- `test/java-rearrange.test.js`: 순서, 필드의 의존, 주석, 빈 줄, 선택, 저장할 때의 실행.
- `test/project-files.test.js`: Rename File.
- `test/desktop-refactoring-window.test.js`, `test/desktop-workbench-actions.test.js`, `test/desktop-workbench-actions-on-save.test.js`: 창의 모양과 연결.
- 실제 Java 엔진에 21가지 경우를 시키고 결과를 javac로 컴파일했다(`_local/qa-0322/probe/`). 컴파일되지 않는 하나는 먼저 문제를 알렸고, 시험이 계속을 고른 것이다.

## 설치본 결과

설치한 0.322.0(커밋 9b773c80)에서 주 메뉴와 키로 다음을 실행해 봤다.

- Invert Boolean, Make Static, Convert To Instance Method가 각각 창을 열고 코드를 바꿨다. 매번 Ctrl+Z 한 번으로 처음과 같아졌다.
- Rearrange Code가 클래스의 멤버를 다시 늘어놓았고, 한 번에 되돌아갔다. Reformat File 창에서 Rearrange code를 골라도 같았다.
- Rename File로 `Order.java`를 `Other.java`로 바꾸니 클래스와 생성자의 이름도 바뀌었다. Database 모드의 SQL 파일에서도 창이 열린다.
- Refactor This에 Make Static이 켜진 행으로 나온다.
- 주 메뉴의 켜진 행: Java 361개(꺼짐 159). Database 모드의 주 메뉴는 이번에 바꾸지 않아 세지 않았다.

누르지 않은 것

- 부르는 곳이 다른 파일에 있는 경우, 매개변수의 클래스로 옮기는 경우, 원래 메서드를 남기는 경우. 시험과 실제 엔진 검사에서만 확인했다.
- 저장할 때의 정렬은 시험용 앱에서만 확인했다.

시험 5,842개를 한꺼번에 돌렸을 때 5,347개가 통과하고 494개는 조건이 맞지 않아 건너뛰었다. 나머지 하나는 시간이 넘은 것이었고, 따로 돌리면 통과한다.
