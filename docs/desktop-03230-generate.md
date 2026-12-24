# Desktop 0.323.0 Generate

Alt+Insert의 Generate 팝업과 Override Methods(Ctrl+O), Implement Methods(Ctrl+I), Delegate Methods가 IntelliJ IDEA의 창으로 움직인다. 지금까지는 간단한 목록에서 골랐다.

## 원본 기록

IntelliJ IDEA 2026.3의 시험용 프로젝트에 직접 만든 클래스 여덟 개를 두고 봤다. 창마다 코드를 만들어 보고, 만든 코드는 매번 되돌렸다. 기록은 `_local/qa-0323/observed.md`, 그림은 `orig-idea/pages-0323`에 있다. 다음은 원본에서 보지 못했다.

- toString()이 이미 있을 때 나오는 질문에서 No를 누른 결과
- 만들 수 없는 자리에서 나오는 안내

## 바꾼 것

### Generate 팝업

- 캐럿이 있는 타입에 맞는 행만 나온다. 클래스, enum, record, 인터페이스마다 행이 다르고 클래스 밖에서는 Copyright만 남는다.
- Constructor, Getter, Setter, Getter and Setter, equals() and hashCode(), toString(), Override Methods, Implement Methods, Delegate Methods, Test가 있다. Copyright는 아직 꺼져 있다.

### 멤버를 고르는 창

- 클래스 아래에 멤버를 보이는 트리다. Ctrl과 Shift로 여러 개를 고르고, Ctrl+A로 모두 고르고, 글자를 치면 찾는다.
- 위쪽 버튼으로 이름순, 클래스 보이기, 구현할 메서드 보이기, 모두 펴기와 접기를 한다.
- Enter나 더블 클릭이 OK다.

### 만드는 코드

- **Constructor**: 상위 클래스에 생성자가 여럿이면 먼저 고른다. 값이 없는 final 필드는 처음부터 골라져 있다. record는 Compact와 Canonical 중에서 고른다.
- **Getter, Setter**: 템플릿은 IntelliJ Default, Records style, Builder다. 이미 있는 접근자의 필드는 목록에 없다.
- **equals() and hashCode()**: 네 쪽짜리 창이다. java.util.Objects와 IntelliJ Default 템플릿, instanceof와 getClass() 비교, getter 사용 여부를 고른다. 이미 있으면 지우고 새로 만들지 묻는다.
- **toString()**: 템플릿 다섯 개(문자열 더하기 두 가지, StringBuffer, StringBuilder, StringJoiner)를 쓴다. 상위 클래스의 보이는 필드도 고를 수 있다.
- **Override, Implement**: 상위 클래스와 인터페이스별로 묶어 보인다. 문서 주석을 가져오거나 빈 주석을 만들고, @Override를 뺄 수 있다.
- **Delegate**: 필드를 고른 다음 그 필드로 넘길 메서드를 고른다.

코드는 캐럿 자리에 들어간다. 멤버 안에 있으면 그 앞에 놓인다. 필요한 import도 함께 들어가고, 한 번의 Ctrl+Z로 되돌아간다. 고른 템플릿과 상자는 기억한다.

새 import는 이제 어느 기능에서 넣든 원본처럼 묶음으로 나뉜다. 다른 라이브러리, javax와 java, static 순서이고 묶음 사이에 빈 줄이 있다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- 만들 수 있는 것이 없으면 창 대신 캐럿 옆에 이유를 알린다.
- 매개변수가 같은 생성자가 이미 있으면 만들지 않는다.
- 안내와 질문의 글은 새로 썼다.

## 원본과 다른 점

- Delegate의 대상은 필드만 된다. 원본은 매개변수가 없는 메서드도 보인다. Delegate의 Copy JavaDoc도 꺼져 있다.
- equals와 toString의 Apache Commons, Guava, Groovy 템플릿과 템플릿을 고치는 버튼은 꺼져 있다.
- Copy all annotations는 꺼져 있다. 원본에서는 켜도 주석이 복사되지 않았다.
- record의 Custom… 생성자는 꺼져 있다.
- import는 하나씩 쓴다. 원본은 같은 패키지의 것이 많아지면 `*`로 묶는다.
- 가져온 문서 주석의 태그를 줄 맞추지 않는다.
- 익명 클래스 안에서는 그 바깥 클래스에 만든다. 0.494.0부터 Ctrl+I와 Ctrl+O는 그 익명 클래스에 만든다.
- 소스가 없는 라이브러리의 매개변수 이름은 타입에서 짓는다.

## 시험

- `test/java-generate.test.js`: 원본이 만든 코드와 같은지.
- `test/java-generate-windows.test.js`: 명령에서 바뀐 파일까지의 흐름.
- `test/desktop-refactoring-window.test.js`: 트리, 여러 쪽짜리 창, 팝업의 모양과 키.
- 실제 Java 엔진에 23가지 경우를 시키고 결과를 javac로 컴파일했다(`_local/qa-0323/probe/`). 만든 코드 때문에 생긴 오류는 없었다. List에 넘기는 경우는 Java 21의 메서드가 들어 있어 시험에 쓴 JDK 20에서 컴파일되지 않는다.

## 설치본 결과

설치한 0.323.0(커밋 eb254574)에서 시험용 클래스 하나로 다음을 실행해 봤다. 매번 Ctrl+Z 한 번으로 처음과 같아졌다.

- Alt+Insert 팝업에서 Constructor, Getter and Setter, equals() and hashCode(), toString().
- Constructor는 부모 생성자를 고르는 창과 필드를 고르는 창이 차례로 열린다. 부모 생성자의 예외가 새 생성자에 `throws`로 붙고 import도 들어갔다.
- Ctrl+O와 Ctrl+I의 창, 코드 메뉴의 Delegate Methods….
- 주 메뉴의 켜진 행: Java 363개(꺼짐 157). 이 가운데 Last Edit Location은 앞서 편집한 적이 있어서 켜진 것이다. Database 모드의 주 메뉴는 이번에 바꾸지 않아 세지 않았다.

누르지 않은 것

- 레코드의 생성자, 이미 있는 equals()와 toString()을 바꾸겠느냐는 물음, JavaDoc 상자. 시험과 시험용 앱에서만 확인했다.

시험 5,863개를 한꺼번에 돌렸을 때 5,366개가 통과하고 494개는 조건이 맞지 않아 건너뛰었다. 나머지 셋은 시간이 넘은 것이었고, 따로 돌리면 통과한다.
