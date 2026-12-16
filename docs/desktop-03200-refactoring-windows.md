# Desktop 0.320.0 편집기 안의 리팩터링과 그 창

이름 바꾸기, 변수와 상수와 필드와 매개변수 만들기, 메서드 추출, 시그니처 바꾸기, 인라인이 IntelliJ IDEA의 흐름으로 움직인다. 이름은 편집기 안에서 바로 고치고, 같은 키를 한 번 더 누르면 창이 열리고, Preview는 Find 창에 바뀔 곳을 보인다. 앞 버전까지는 VS Code의 입력 칸과 목록이었다.

## 원본 기록

IntelliJ IDEA 2026.3의 시험용 프로젝트에서 창을 열고 취소하며 봤다. 리팩터링은 하나도 실행하지 않았고, 편집기 안에서 만든 이름은 되돌렸다. 기록은 `_local/qa-0320/observed.md`, 그림은 `orig-idea/pages-0320/`에 있다.

## 바꾼 것

### Rename (Shift+F6)

- 이름에 테두리가 생기고 다른 사용처가 초록 배경이 된다. 글자를 치면 모두 같이 바뀌고 Enter가 끝내고 Escape가 되돌린다.
- 쓰는 중에 Shift+F6을 한 번 더 누르면 Rename 창이 열린다. 주석과 문자열, 텍스트 파일에서도 찾을 수 있고 범위를 고른다. 주석이나 텍스트에서 찾은 것이 있으면 바꾸기 전에 미리보기를 거친다.
- 클래스 이름을 바꾸면 파일 이름도 바뀐다.
- SQL에서는 테이블의 별칭과 WITH의 쿼리 이름을 바꾼다. 모든 데이터베이스의 콘솔에서 되고 연결이 없어도 된다.

### Introduce Variable, Constant, Field, Parameter (Ctrl+Alt+V, C, F, P)

- 고른 식이 없으면 커서를 둘러싼 식들 가운데 하나를 목록에서 고른다. 같은 식이 여러 곳에 있으면 한 곳만 바꿀지 모두 바꿀지 묻는다.
- 선언이 편집기 안에 생기고 이름이 골라져 있다. 아래에 이름 후보가 나오고, 톱니나 Alt+Shift+O가 선택을 보인다.
- 상수, 필드, 매개변수는 같은 키를 한 번 더 누르면 창이 열린다. 필드는 어디에서 값을 넣을지, 상수는 어느 클래스에 둘지, 매개변수는 앞 시그니처를 남길지 고른다.

### Extract Method (Ctrl+Alt+M)

- 새 메서드와 부르는 자리가 바로 생기고 이름을 고친다. 한 번 더 누르면 창에서 공개 범위, static, 매개변수의 순서와 이름을 고른다.

### Change Signature (Ctrl+F6)

- 공개 범위, 반환 타입, 이름, 매개변수, 예외를 한 창에서 고치고 아래에서 새 시그니처를 본다.
- 부르는 곳을 고치거나, 앞 시그니처를 남겨 새 메서드로 넘긴다.

### Inline (Ctrl+Alt+N)

- 지역 변수는 선언에서 바로, 사용처에서는 한 곳인지 모두인지 묻고 바꾼다.
- 메서드와 필드는 창에서 모두 바꾸고 지우기, 모두 바꾸고 남기기, 이 자리만 바꾸기를 고른다.

### 미리보기

- Rename, Change Signature, Inline, Introduce Parameter의 Preview가 Find 창의 Refactoring Preview 탭에 바뀔 곳을 나무로 보인다. Refactor가 실행하고 Cancel이 닫는다.
- 나무에서 제외한 자리는 그대로 남는다.

### 고친 것

- 클래스의 이름을 바꾼 뒤 저장하지 않은 새 파일에 File Cache Conflict 창이 열렸다.
- 새 프로필에서 Hierarchy 창이 245픽셀로 좁게 열렸다. 처음에는 450픽셀로 연다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- 매개변수나 지역 변수, 객체의 값을 읽는 식은 상수로 만들지 않고 이유를 알린다.
- 앞 시그니처를 남길 때 새 매개변수의 값이 다른 매개변수를 쓰면, 부르는 곳에 식을 적지 않고 앞 시그니처가 넘긴다.
- 제외한 호출을 다른 호출과 구별할 수 없으면 아무것도 바꾸지 않고 알린다.
- SQL에서 한 이름이 두 테이블을 뜻하게 되는 새 이름은 거절한다. 어느 테이블인지 알 수 없는 같은 낱말이 문장에 있을 때도 거절한다.
- 안내와 오류의 글은 새로 썼다.

## 원본과 다른 점

- Refactor This(Ctrl+Alt+Shift+T)는 아직 앞의 목록이다. 번호가 있는 원본의 작은 창은 다음 버전에서 만든다.
- Extract Interface, Extract Superclass, Pull Members Up, Push Members Down, Move, Safe Delete, Encapsulate Fields의 창은 아직 앞 모양이다.
- 이름 후보가 원본과 다를 때가 있다. 시험한 필드에서 원본은 `other`, 여기서는 `i`가 먼저 나왔다.
- Inline 창의 주석과 텍스트 찾기, Rename 창의 Rename test method, Change Signature의 Propagate Parameters…와 Use Any Var, 창의 "…" 단추가 꺼져 있다.
- 값을 쓰지 않는 호출을 인라인하면 변수가 하나 남는다.
- 한 메서드 안의 호출 두 개를 인라인할 때 지역 변수의 이름이 겹치면 거절할 수 있다.
- Extract Method가 다른 곳의 같은 코드도 묻지 않고 새 메서드로 바꾼다.
- 미리보기에서 한 줄에 있는 호출 두 개는 한 행이라 함께 제외된다.
- 재정의된 메서드의 공개 범위를 줄이면 `@Override`가 선언과 같은 줄에 남을 수 있다.
- SQL의 열, 테이블 이름은 여기서 바꾸지 않는다. MySQL과 MariaDB의 연결된 파일에서는 앞 버전처럼 출력 열의 별칭도 바꾼다.

## 시험

- `test/java-introduce.test.js`: 식 찾기, 이름 후보, 값이 읽는 것, 바뀐 곳 세기, 제외한 호출 남기기, 여러 변경 합치기.
- `test/java-refactoring-windows.test.js`: 명령의 흐름, 창에 주는 값, 미리보기, 제외, 거절.
- `test/desktop-refactoring-window.test.js`: 편집기 안의 이름, 목록, 톱니, 창들.
- `test/sql-local-names.test.js`, `test/sql-rename-vscode.test.js`: SQL의 별칭과 WITH의 이름.
- Java 엔진에 직접 물은 답은 `_local/qa-0320/probe/`에 있다.

## 설치본 결과

설치한 0.320.0(커밋 54ec5ade)에서 실제 키로 다음을 눌러 봤다. 창을 연 다음에는 모두 취소했고 코드는 그대로였다.

- Shift+F6이 메서드의 이름을 편집기 안에서 잡고, 한 번 더 누르면 Rename 창(430x302)이 열린다. Ctrl+F6은 Change Signature 창(593x517)을 연다.
- Ctrl+Alt+V는 편집기 안에서 변수를 만들고, 한 번 더 누르면 Declare final과 Declare var type의 작은 창이 뜬다. Ctrl+Alt+C, F, P, M은 두 번째에 Introduce Constant, Introduce Field, Introduce Parameter, Extract Method 창을 연다.
- 값에 지역 변수가 있으면 상수와 매개변수로 만들 수 없다는 글이 캐럿 위에 뜬다.
- Introduce Parameter의 Preview가 Find 창에 바뀔 호출 두 개를 보이고, Cancel이 닫는다.
- 호출에서 Ctrl+Alt+N이 Inline Method 창(427x264)을 연다.
- SQLite 콘솔에서 Shift+F6으로 테이블의 별칭을 바꾸면 쓰인 네 자리가 함께 바뀌고, Ctrl+Z 한 번으로 돌아온다.
- 새 프로필에서 Ctrl+H로 연 Hierarchy 창이 400픽셀 너비로 열린다.
- 주 메뉴의 켜진 행: Java 355개(꺼짐 165), Database 233개(꺼짐 86).

설치본에서 찾은 문제

- 다른 클래스가 재정의한 메서드에서는 Introduce Parameter가 되지 않는다. 값이 다른 매개변수를 쓸 때도 그랬다. 0.321.0에서 고친다.
- Introduce Parameter의 Preview에서 호출이 Unclassified로 묶인다. 0.321.0에서 고친다.
- 앱을 켠 뒤 처음 누른 Ctrl+Alt+F가 한 번 늦게 떴다. 다시 눌렀을 때는 1.5초 안에 떴다.

누르지 않은 것

- MariaDB 콘솔의 별칭 바꾸기. 시험에서만 확인했다.

시험 5,788개를 한꺼번에 돌렸을 때 5,292개가 통과하고 493개는 조건이 맞지 않아 건너뛰었다. 나머지 3개는 시간이 넘은 것이다. 따로 돌리면 Git 창과 데이터 소스 창의 시험은 통과한다. MariaDB 권한을 읽는 시험 하나는 따로 돌려도 이 PC에서 서버가 3분 안에 뜨지 않아 확인하지 못했다. 이번 변경이 닿지 않은 부분이다.
