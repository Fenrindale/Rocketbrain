# Desktop 0.321.0 클래스의 리팩터링과 Refactor This

인터페이스와 상위 클래스 추출, 멤버 올리기와 내리기, 필드 캡슐화, 옮기기, 복사, 안전한 삭제가 IntelliJ IDEA의 창으로 움직인다. Refactor This는 번호가 있는 작은 창이 되었다. Java 엔진의 색인이 낡아 이름 바꾸기와 사용처 찾기가 빈 답을 내던 문제도 고쳤다.

## 원본 기록

IntelliJ IDEA 2026.3의 시험용 프로젝트에서 창을 열고 취소하며 봤다. 리팩터링은 하나도 실행하지 않았다. 기록은 `_local/qa-0321/observed.md`와 `_local/qa-0320/observed.md`, 그림은 `orig-idea/pages-0320`에 있다. 다음은 원본에서 보지 못했다.

- 안전한 삭제에서 사용처가 나온 뒤의 창
- 다른 메서드를 재정의한 메서드에서 Rename과 Safe Delete가 묻는 것

## 바꾼 것

### Refactor This (Ctrl+Alt+Shift+T)

- 커서가 있는 자리의 리팩터링이 번호와 함께 작은 창에 나온다. 숫자를 누르면 그 행이 실행된다.
- 여기서 할 수 없는 행은 원본의 자리에 흐리게 남는다.

### Extract Interface, Extract Superclass

- 이름, 패키지, 올릴 멤버를 한 창에서 고른다. 상위 클래스에서는 메서드를 abstract로만 남길 수도 있다.

### Pull Members Up, Push Members Down

- 멤버를 표에서 고른다. 고른 멤버가 쓰는 다른 멤버가 빠지면 파란색으로 표시하고, 옮긴 뒤 문제가 생기는 멤버에는 표지가 붙는다.
- Push Members Down은 Preview에서 바뀔 곳을 먼저 볼 수 있다.

### Encapsulate Fields

- 필드마다 getter와 setter의 이름을 고치고, 공개 범위와 바꿀 사용처를 고른다.

### Move (F6), Copy Class (F5)

- 클래스는 패키지를, static 멤버는 받을 클래스를 정한다. 필요하면 공개 범위를 넓히고 import를 고친다.
- 옮긴 뒤 코드가 깨질 자리가 있으면 먼저 보이고 계속할지 묻는다.

### Safe Delete (Alt+Delete)

- 사용처를 찾아보고 없으면 지운다. 남아 있으면 그 수를 알리고 View Usages로 Find 창에 보이거나 그대로 지운다.
- 매개변수를 지우면 부르는 곳의 값도 함께 지운다.

### 재정의한 메서드

- Change Signature가 기반 메서드를 바꿀지 먼저 묻는다.
- Introduce Parameter가 매개변수를 받을 메서드를 작은 창에서 고르게 한다.

### Project 트리와 메뉴

- Java 파일의 오른쪽 메뉴와 Refactor 메뉴에서 위의 리팩터링이 열린다.

### 고친 것

- 앱을 닫기 직전에 바꾼 파일이 Java 엔진의 색인에 들어가지 않았다. 다시 켠 뒤 그 파일의 메서드에서 이름 바꾸기가 아무 일도 하지 않았고 사용처가 비었다. 이제 바꿀 때마다 색인을 저장한다. 앞 버전이 남긴 색인은 처음 켤 때 한 번 다시 읽는다.
- 백업에서 되살린 파일처럼 날짜가 색인보다 오래된 파일의 사용처가 비었다. 파일 자신의 사용처가 빠진 것을 알아채면 다시 읽는다. 이때 파일의 날짜를 잠깐 바꿨다가 되돌린다.
- 흔한 이름의 메서드에서 이름 바꾸기가 1.5초 늦게 시작했다. 엔진의 답이 늦으면 파일 안의 표시로 먼저 시작한다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- 지역 변수를 안전하게 지울 때 값에 다른 효과가 있으면 그 식은 남긴다.
- 문제가 있는 옮기기는 한 창에서 묻고 Continue로 이어 간다.
- 클래스가 아닌 타입에서는 Refactor This에 Extract Superclass 행이 없다.
- 안내와 오류의 글은 새로 썼다.

## 원본과 다른 점

- 기반 메서드가 있을 때 지금 메서드만 바꾸는 선택(Current Method, Refactor super method 풀기)은 꺼져 있다. 엔진이 계층 전체만 바꾼다.
- 기반 메서드가 라이브러리에 있으면 바꾸지 않고 이유를 알린다.
- 원본은 Extract Interface와 Extract Superclass의 Preview가 회색이었다. 여기서는 켜져 있다.
- 원래 클래스의 이름을 바꾸고 새 타입에 앞 이름을 주는 선택은 아직 꺼져 있다.
- Extract Interface 뒤에 사용처를 인터페이스로 바꿀지 묻지 않는다.
- 다른 소스 폴더 고르기, 창의 "…" 단추, Make inner class of가 꺼져 있다.
- 안쪽 클래스를 밖으로 옮기기와 인스턴스 메서드 옮기기는 앞 버전의 흐름이다.
- 트리의 Safe Delete는 앞 버전의 창을 쓴다.
- 색인이 낡은 것은 파일 자신의 사용처가 빠졌을 때만 알아챈다. 다른 파일의 사용처만 빠진 것은 알지 못한다.
- Type Migration, Use Interface Where Possible, Extract Delegate, Parameter Object, Make Static, Invert Boolean은 아직 없다.

## 시험

- `test/java-class-refactorings.test.js`: 멤버 표, 추출, 올리기와 내리기, 캡슐화, 옮기기, 삭제, 엔진에 허용된 요청.
- `test/java-refactoring-windows.test.js`: 재정의한 메서드의 물음, 늦은 엔진에서 시작하는 이름 바꾸기.
- `test/java-forgotten-usages.test.js`, `test/java-maven-importer-runtime.test.js`: 빠진 사용처와 색인의 날짜.
- `test/desktop-refactoring-window.test.js`, `test/sql-statement-chooser.test.js`: 창과 작은 창의 모양.
- 실제 Java 엔진에 23가지 경우를 시키고 결과를 javac로 컴파일했다(`_local/qa-0321/probe/`). 컴파일되지 않는 일곱 경우는 모두 먼저 문제를 알렸고, 시험이 계속을 고른 것이다.

## 설치본 결과

설치한 0.321.0(커밋 01c60e9f)에서 실제 키로 다음을 눌러 봤다.

- F6은 Move 창, F5는 Copy Class 창, Alt+Delete는 Safe Delete 창(449x152), Shift+F6은 편집기 안의 이름, Ctrl+Alt+Shift+T는 번호가 있는 Refactor This 창을 연다.
- 재정의한 메서드에서 Ctrl+F6을 누르면 Super Method Found가 먼저 묻는다. Base Method를 고르고 이름을 바꿔 실행하니 기반 클래스의 선언, 하위 클래스의 선언과 호출이 함께 바뀌었다. Ctrl+Z 한 번으로 모두 돌아왔다.
- Copy Class를 실행하니 이름과 형식 인수까지 바뀐 새 클래스가 생기고 열렸다.
- Extract Interface, Extract Superclass, Pull Members Up, Push Members Down, Encapsulate Fields 창이 열린다. Pull Members Up에서 남는 메서드를 쓰는 메서드를 올리려 하면 Problems Detected가 그 이름을 알린다. 거기서 취소했고 코드는 그대로였다.
- 앱을 끄고 다시 켠 뒤에도 이름 바꾸기가 선언과 사용처를 모두 찾았다.
- Database 모드에서 SQLite 테이블이 열리고 행이 나온다.
- 주 메뉴의 켜진 행: Java 357개(꺼짐 163), Database 233개(꺼짐 86).

누르지 않은 것

- Extract Interface, Extract Superclass, Push Members Down, Encapsulate Fields, Move의 실행. 설치본이 아니라 시험과 시험용 앱에서만 실행했다.
- Find 창의 Preview로 이어지는 길도 시험용 앱에서만 봤다.

시험 5,820개를 한꺼번에 돌렸을 때 5,322개가 통과하고 493개는 조건이 맞지 않아 건너뛰었다. 나머지 5개는 시간이 넘은 것이었고, 따로 돌리면 통과한다.
