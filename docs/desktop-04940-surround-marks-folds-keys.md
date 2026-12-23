# Desktop 0.494.0: 감싸기 팝업, 상속 표시, 접힌 코드, 도구 창의 키

Surround With가 원본과 같은 팝업으로 열리고, Java 편집기 옆에 구현과 재정의를 가리키는 표시가 생겼다. Java 파일은 한 줄 메서드와 제네릭 인수를 접은 채로 열린다. 도구 창의 트리에서 Escape, 글자 입력, F4, Alt+F7 같은 키가 원본처럼 움직인다. 닫는 중괄호를 치면 그 블록이 정리되고, 익명 클래스는 메서드까지 쓰인다. 이름 위의 팝업은 문제와 문서를 함께 보인다. 긴 SQL 파일도 100문장, 128 KiB에서 멈추지 않는다.

## 원본에서 본 것

IntelliJ IDEA 2026.3과 DataGrip 2026.3에서 시험용 파일로 직접 눌러 보고 적었다(2026-12-23). 파일은 메모리에서만 바꾸고 되돌렸다.

- **Surround With (Ctrl+Alt+T)**: 커서 자리에 가운데 제목이 있는 팝업이 뜬다. 줄 앞에 1~9, 0, A, B, C가 붙고 그 글자를 누르면 바로 고른다. 문장이면 if부터 `{ }`까지 열한 줄과 주석 두 줄, 식이면 괄호와 캐스트와 부정이 나온다. 아래에 "Live Templates" 머리글과 틀의 줄, 마지막에 "Configure Live Templates…"가 있다. 아래에서 읽는 선언을 감싸면 선언은 앞에 남는다. SQL에서는 괄호, 함수, 따옴표, 그리고 괄호 안의 쿼리를 다른 쿼리의 테이블로 만드는 줄이 나온다.
- **편집기 옆의 표시**: 구현하거나 재정의한 메서드에는 위를 가리키는 표시가, 구현되거나 재정의되는 인터페이스, 클래스, 메서드에는 아래를 가리키는 표시가 이름이 있는 줄에 선다. 자기를 부르는 줄에는 둥근 화살표가 선다. 마우스를 올리면 대상이 줄로 적힌 툴팁이 뜨고, 누르면 대상이 하나일 때 바로 가고 여럿이면 목록이 표시 옆에 열린다. 람다에는 표시가 없다.
- **접힌 코드**: Java 파일을 열면 한 줄 메서드가 `{ 문장 }` 꼴의 한 줄로, 제네릭 인수가 `<~>`로, @SuppressWarnings의 값이 접혀 있다. 접힌 자리로 커서가 들어가면 펴진다. 설정의 Code Folding 쪽에서 무엇을 접을지 고른다.
- **도구 창의 키**: 트리에서 Escape는 편집기로 간다. Ctrl+F나 글자를 치면 트리 위에 "Search" 칸이 열리고 Escape는 칸만 닫는다. Ctrl+Shift+Tab은 Ctrl+Tab과 같은 Switcher를 연다. Structure에서 F4는 멤버로 가고 Alt+F7은 쓰임을 찾는다. Ctrl+F12는 JSON, XML, HTML, HTTP 파일에서도 File Structure 팝업을 연다. DataGrip의 Files에서 Alt+F7은 쓰임이 없으면 편집기 아래 가운데에 작은 알림을 보인다.
- **닫는 키**: 줄에 혼자 선 `}`를 치면 여는 줄에 맞춰지고 블록 안이 정리된다. case 뒤의 `:`는 switch 안으로 한 칸 들어간다.
- **익명 클래스**: `new` 뒤에서 인터페이스를 고르면 구현할 메서드가 @Override와 함께 선언된 순서로 쓰인다.
- **이름 위의 팝업**: 경고가 있는 이름에 마우스를 올리면 문제의 글과 고치기 링크가 머리로 붙고 그 아래에 문서가 나온다.
- **명령 완성**: 선언하는 이름, 타입 낱말, 화살표 case 뒤처럼 0.493.0에서 다르던 자리의 목록을 다시 적었다. 다른 이름을 통째로 쳐서 찾은 명령은 "Commands" 머리글 위에 선다.

## 바뀐 것

- **Surround With**: src/java/surround-forms.js와 src/db/surround-forms.js가 자리마다 줄을 정하고 글을 만든다. 팝업은 Statements와 Unwrap 목록이 쓰던 것을 넓혔다. 고른 틀은 작업대의 라이브 템플릿으로 펼쳐져 변수를 차례로 묻는다. 틀 네 개의 설명은 원본 목록의 글과 같다.
- **표시**: src/java/inheritance-marks.js가 글에서 후보를 찾고 Java 엔진에 묻는다. desktop/workbench/rocketbrainGutterMarks.ts가 실행 화살표와 중단점 옆 칸에 그리고, 툴팁과 대상 목록을 연다. Gutter Icons 쪽의 Java 다섯 줄(Implemented method, Implementing method, Overridden method, Overriding method, Recursive call)로 끄고 켠다.
- **접기**: src/java/default-folds.js가 접을 범위를 주고 desktop/workbench/rocketbrainCodeFolds.ts가 파일을 열 때 한 번 접는다. 줄 전체를 접는 것은 편집기의 접기 그대로이고, 한 줄로 보이는 모양은 장식이어서 글은 바뀌지 않는다. Code Folding 쪽의 Java 열 줄이 실제 설정이 됐다.
- **도구 창의 키**: desktop/workbench/rocketbrainTreeSearch.ts. Escape는 트리와 작업대가 그리는 창에서 편집기로 간다. 검색 칸은 글자 그대로, 낱말의 첫머리(CamelHumps), 첫 글자로 찾는다. Problems, Commit, Git, Find의 칸과 Recent Files도 같은 방식으로 찾는다. Ctrl+F4는 도구 창에서 그 창의 탭을 닫거나 창을 숨긴다. Ctrl+NumPad+와 Ctrl+NumPad-는 도구 창의 트리를 모두 펴고 접는다. Git 창에서는 Alt+Shift+A(Show All Affected Files), Ctrl+L(글 필터), Shift+F6(브랜치 이름과 커밋 메시지)이 된다.
- **편집 키**: desktop/workbench/rocketbrainEditKeys.ts. Ctrl+Shift+Tab은 Switcher, Escape는 Parameter Info를 닫는다. 가운데 버튼과 Ctrl+클릭은 선언이나 쓰임으로, Ctrl+Alt+클릭은 구현으로, Ctrl+Shift+클릭은 타입으로 간다. 찾기 칸의 Alt+Down은 Search History를 연다. Ctrl+Alt+Z는 커서가 닿은 바뀐 줄만 되돌린다. 도구 창에서 연 비교 탭은 Escape로 닫힌다. Database 모드에서 연결이 없을 때 SQL 편집기의 Ctrl+Alt+Shift+N도 Search Everywhere를 연다.
- **닫는 키와 익명 클래스**: src/java/closing-keys.js와 src/java/anonymous-class.js. 블록 정리는 Java 엔진의 포매터가 하고 되돌리기 한 번에 정리만 돌아간다. 설정 `rocketbrain.java.reformatBlockOnBrace`와 Smart Keys 쪽의 "Reformat block on typing '}'" 줄로 끈다.
- **이름 위의 팝업**: Java 모드의 Java 파일과 Database 모드의 SQL 파일에서는 문제의 툴팁 대신 우리 팝업이 문제를 머리에 싣는다. MySQL과 MariaDB의 테이블, 뷰, 컬럼 이름도 문서 팝업을 보인다.
- **명령 완성**: 56자리의 목록을 고쳤다. 다른 이름 전체로 찾은 명령 줄 아래에 "Commands" 머리글이 서고, 그런 줄만 있으면 머리글이 없다. Generate의 Getter와 Setter 창은 커서가 선 필드를 고른 채 열린다.
- **콘솔과 결과**: 실행, 문장 목록, 매개변수, 서식, 완성에서 100문장과 128 KiB 한도가 없어졌다(편집기에서 실행하는 글은 20 MB까지). WHERE와 ORDER BY 칸에 색과 완성 목록이 생겼다. 결과 도구 막대의 단추는 그린 아이콘이다. Query Execution 쪽의 세 줄(매개변수 검토, 실행 시간, 위험한 쿼리 경고)이 켜고 끌 수 있는 설정이 됐다. Search Everywhere에서 MySQL과 MariaDB의 테이블을 Enter로 고르면 데이터가 열린다.

## 정한 것

- 표시와 접기 모듈은 제목 막대 모듈이 불러서 싣는다. 진입점에 따로 넣지 않는다.
- 표시의 설정 다섯 개는 작업대 모듈이 등록한다. package.json에는 없다.
- "Reformat block on typing '}'" 줄은 Java 모드에서만 실제 설정이고 Database 모드에서는 원본의 표시만 보인다. Code Folding의 Java 줄과 같다.
- Files의 Alt+F7 알림은 편집기 아래 가운데에 선다. Find 도구 단추가 화면에 있으면 전처럼 그 옆에 선다. Ctrl+Alt+Shift+F7도 같은 알림을 연다.
- Generate의 창은 커서가 필드의 선언 안에 있을 때만 그 필드를 고른다. 세미콜론 뒤에서는 전처럼 첫 필드다.
- Database Output 쪽에서 Escape가 편집기로 가는 것은 원본 기록에 없어서 넣지 않았다.

## 남은 것

- 주석 안의 `T. Surround with <tag></tag>` 줄, 빈 줄의 목록, 불 식의 `if (expr) {...}` 줄, 팝업 아래의 미리 보기 안내는 없다.
- 표시는 줄 번호 왼쪽 칸에 선다. 원본은 번호 오른쪽이다. 추론한 어노테이션의 `@` 표시는 없다.
- 접힌 한 줄 메서드 안의 인레이 힌트는 그려지지 않는다. 접힌 주석은 요약 글 대신 첫 줄과 `...`을 보인다.
- TODO 창의 검색은 아직 글자 그대로만 찾는다. 떼어 낸 도구 창에는 검색 칸과 Escape가 없다.
- Parameter Info는 아직 서명 하나와 숫자다. 원본은 모든 서명을 줄로 보인다. 바뀐 줄의 팝업에는 Rollback Lines 줄이 없다. Ctrl+Shift+클릭은 누르는 순간 선택이 잠깐 늘어난다.
- Page Size의 All은 아직 5,000줄까지다. 한 문장이 128 KiB를 넘으면 이름 검사와 읽기 전용 콘솔에 한도가 남아 있다.
- 명령 완성에서 선언하는 이름의 Type info와 Introduce, for 머리 변수의 Safe delete, enum 상수의 Move는 목록에 없다.
- 익명 클래스와 닫는 중괄호, 표시는 Java 엔진의 답을 흉내 낸 시험으로만 확인했다. 설치본에서 처음 확인한다.
