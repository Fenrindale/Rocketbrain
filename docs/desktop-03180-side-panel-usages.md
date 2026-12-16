# Desktop 0.318.0 표 옆의 칸, Find Usages 창, Unwrap/Remove

데이터베이스의 표 옆에 DataGrip처럼 Record, Value, Aggregates 칸이 열린다. Java의 Find Usages는 IntelliJ IDEA처럼 무엇을 어디에서 찾을지 고르는 창이 있고, 결과가 쓰인 방식으로 나뉜다. 코드의 바깥 틀만 벗기는 Unwrap/Remove와 파일 안의 사용처 강조가 생겼다.

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 시험용 프로젝트에서 봤다. 기록은 `_local/qa-0318/observed.md`(옆 칸)와 `_local/qa-0318/observed-java.md`(Java)에, 그림은 `orig-dg/pages-0318/`과 `orig-idea/pages-0318/`에 있다. DataGrip에서 고친 셀은 모두 되돌렸고 데이터베이스로 보낸 것은 없다.

## 바꾼 것

### 표 옆의 칸

- 쿼리 결과와 테이블 데이터에서 Shift+Enter가 Value를, Ctrl+Shift+Enter가 Record를 연다. 도구 막대의 Record View 단추는 칸을 열고 닫는다.
- Record는 고른 행을 열마다 글상자 하나로 보인다. 톱니 메뉴에서 이름을 왼쪽에 두는 배치로 바꿀 수 있다.
- Value는 고른 셀의 값을 여러 줄로 보인다. SQL 식으로 바꾸는 단추와 줄바꿈 단추가 있다.
- 두 탭에서 글자를 치면 표의 셀이 바로 바뀐다. 데이터베이스에는 Submit을 누를 때 간다. Escape는 표로 돌아간다.
- Aggregates는 고른 셀의 합계, 평균 같은 열 가지 계산을 표로 보인다. 톱니 메뉴에서 하나씩 끄고 켠다. 상태 표시줄의 Show All Aggregators가 이 탭을 연다.
- 칸은 표의 오른쪽이나 아래에 둔다. 자리와 끈 계산은 다음에 열 때도 남는다.
- 같은 조회문을 다시 실행해도 칸과 탭이 그대로다.

### Find Usages

- Ctrl+Alt+Shift+F7과 Edit ▸ Find Usages ▸ Find Usages Settings…가 창을 연다. 클래스, 인터페이스, 메서드, 생성자, 필드, 매개변수, 지역 변수, 패키지마다 고를 수 있는 항목이 다르다.
- 고른 항목과 Scope는 남는다. 다음에 Alt+F7을 누르면 그대로 쓴다.
- 결과는 쓰인 방식으로 나뉜다. import, 새 객체 만들기, 정적 멤버, 값 읽기와 쓰기, 형 변환, 주석 같은 이름이다.
- Text occurrences를 켜면 Java가 아닌 파일의 글에서도 찾아 따로 묶는다.
- 찾은 것이 없으면 Find 단추 옆에 풍선이 뜨고, 앞의 결과는 남는다.
- Recent Find Usages가 앞서 찾은 것의 목록을 커서 아래에 연다.

### 파일 안의 사용처와 Unwrap/Remove

- Ctrl+F7이 커서의 이름이 쓰인 곳을 파일 안에서 강조한다. F3과 Shift+F3이 다음과 앞으로 가고 Escape가 지운다. 읽는 곳과 쓰는 곳의 색이 다르다.
- Ctrl+Shift+Delete가 if, for, while, try, 람다 같은 틀의 목록을 연다. 고른 줄에서 사라질 글과 남을 글이 편집기에 바로 보인다.

### 고친 것

- 고칠 수 있는 조회문을 다시 실행하면 결과 탭이 하나 더 생겼다. 이제 같은 탭을 쓴다.
- 초점이 있는 표의 탭을 닫으면 합계가 상태 표시줄에 남았다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- 칸 안에서 Ctrl+Enter는 Submit이다.
- null인 셀을 식으로 바꾸면 `NULL`, 빈 글이면 `''`이 들어간다. 이진 값은 16진수로 친다.
- 칸을 아래에 두어도 표의 머리와 몇 행은 보인다. 원본은 낮은 창에서 표를 다 가린다.
- 틀린 값은 페이지를 넘기면 사라진다.
- 중괄호 없는 부모 아래의 빈 `if`를 벗기면 `;`이 남는다.

## 원본과 다른 점

표 옆의 칸

- 편집기 안의 결과에는 칸이 없다.
- 확인을 거쳐 고치는 결과는 앞 버전의 값 편집 창을 그대로 쓴다.
- 칸의 자리와 끈 계산을 바꾸면 이미 열려 있던 다른 표에는 바로 반영되지 않는다.
- 한 칸 배치로 되돌리는 메뉴의 이름은 원본에서 읽지 못했다.
- Go to Scripts Directory는 꺼져 있다.

Find Usages

- 창은 Java 파일에서만 열린다. Kotlin, XML, SQL에서는 앞 버전의 검색을 쓴다.
- 결과는 파일로 묶인다. 원본은 그 안을 클래스와 메서드로 한 번 더 나눈다.
- 프로젝트와 라이브러리, 모든 곳, Git이 관리하는 파일, 최근에 본 파일, 클래스 계층 같은 Scope는 꺼져 있다. Scope를 새로 만드는 단추도 꺼져 있다.
- 한 번에 1,000곳, 멤버 80개까지 찾는다. 1 MiB가 넘는 파일의 글은 찾지 않는다.
- 최근 목록은 20개이고 창을 닫으면 사라진다.
- 검증되지 않은 사용처를 따로 모으는 Dynamic usages 묶음이 없다.

Unwrap/Remove

- 자원이 여럿인 try를 벗기면 자원이 한 줄에 하나씩 놓인다. 원본은 한 줄에 붙인다.
- 필드의 람다를 벗기면 세미콜론이 하나다. 원본은 둘을 남긴다.
- 중괄호 없는 본문 끝의 주석 뒤에 빈 줄을 넣지 않는다.
- Java에만 있다.

## 시험

- `test/side-panel.test.js`, `test/live-grid.test.js`, `test/results.test.js`: 세 탭, 편집과 틀린 값, 자리, 다시 실행한 결과, 상태 표시줄.
- `test/java-usage-target.test.js`, `test/java-usage-settings.test.js`, `test/desktop-find-window.test.js`, `test/desktop-project-dialogs.test.js`: 찾을 대상과 쓰인 방식, 창의 항목, 남는 선택, 결과의 묶음, 풍선.
- `test/java-unwrap.test.js`, `test/desktop-editor-usages.test.js`, `test/sql-statement-chooser.test.js`: 벗긴 글, 목록과 미리 보기, 강조.
- 원본에서 Unwrap을 114번 눌러 얻은 글과 견줬다. 107번은 같고, 나머지 7번은 위에 적은 차이다.

## 설치본 결과

설치본 확인 전.
