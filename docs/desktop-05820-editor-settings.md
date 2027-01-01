# 0.582.0 Settings: Editor > General과 Editor > Code Editing의 나머지 줄

IntelliJ IDEA 2026.3과 DataGrip에는 있지만 흐리게만 보이던 설정을 쓸 수 있게 했다. 두 모드에서 같고, 열려 있는 편집기에 바로 적용된다. 기본값은 원본의 것이다.

## 설정을 바꾸지 않아도 달라지는 것

- **`Ctrl+←`, `Ctrl+→`(`Shift`와 함께 쓸 때도), `Ctrl+Backspace`, `Ctrl+Delete`가 원본과 같은 자리에서 멈춘다.** `Ctrl+→`는 단어의 끝, `Ctrl+←`는 단어의 처음에서 멈추고, 줄 끝을 지나면 다음 줄의 맨 앞으로 간다. 따옴표 안팎과 `\t` 같은 표기, `>>>=`와 `::` 같은 기호도 원본처럼 나눈다.
- **`*.md`, `*.txt`, `*.rst`, `*.adoc` 파일은 줄이 접힌 채로 열린다.** 다른 파일은 접히지 않는다.
- 접힌 줄에는 이어진다는 화살표가 줄 끝과 다음 줄 앞에 보인다.
- 선언이나 다음 오류처럼 떨어진 자리로 가면 그 줄이 늘 화면 위에서 3분의 1쯤에 온다.
- `Ctrl`+휠로 글자 크기를 바꾸게 해 두었으면 이제 그 편집기만 바뀐다.

## Editor > General

| 줄 | 하는 일 |
| --- | --- |
| Change font size with Ctrl+Mouse Wheel in | `Active editor`는 휠을 돌린 편집기의 그 탭만, `All editors`는 모두 바꾼다. `Reset Font Size`로 되돌린다. |
| Soft-wrap these files | 접힌 채로 열 파일의 이름. `*`는 아무 글자나, `?`는 한 글자, 사이에는 `;`를 쓴다. |
| Add additional indent | 이어지는 줄을 그만큼 더 들여 쓴다. |
| Only show soft-wrap indicators for the current line | 끄면 모든 줄에 화살표가 보인다. |
| Vertical scroll jump, Horizontal scroll offset, Horizontal scroll jump | 커서가 화면을 벗어날 때 한 번에 넘어가는 양과 커서 옆에 남길 글자 수 |
| When moving by words, Upon line break | 단어로 옮길 때 멈추는 자리. 원본의 목록 다섯 가지와 여섯 가지가 모두 있다. |
| Caret behavior | `Move caret, minimize editor scrolling`을 고르면 이미 보이는 자리로 갈 때 화면이 움직이지 않는다. |

`View > Active Editor > Soft-Wrap`은 그 편집기의 그 탭만 바꾼다. 탭을 닫으면 잊고, 다시 열 때는 파일 이름을 따른다.

## Editor > Code Editing

| 줄 | 하는 일 |
| --- | --- |
| Current scope | 커서를 감싼 `{ }` 블록을 줄 번호 옆의 세로줄로 보인다. XML에서는 요소다. 한 줄짜리 블록에는 없다. |
| Specify refactoring options | `In modal dialogs`를 고르면 Rename과 Introduce Variable, Constant, Field, Parameter가 처음부터 창으로 묻는다. |
| Preselect current symbol name for Rename refactoring | 끄면 편집기에서 이름을 바꿀 때 이름이 선택되지 않고 커서가 있던 자리에 남는다. |
| Show inline dialog for local variables | 끄면 지역 변수를 Inline할 때 묻지 않고 모두 바꾼다. |
| Error stripe mark min height | 스크롤 막대 옆 표시의 가장 작은 높이 |
| Autoreparse delay | 입력을 멈춘 뒤 Java와 SQL 인스펙션이 다시 볼 때까지의 시간 |
| The 'Next Error' action goes through | 편집기 오른쪽 위 인스펙션 표시의 메뉴에 있던 것과 같은 설정이다. 한쪽을 바꾸면 다른 쪽도 바뀐다. |
| Suppress with @SuppressWarnings | 끄면 `Alt+Enter`의 Suppress와 Inspect Code가 애너테이션 대신 `@noinspection` 주석을 쓴다. Java 23부터는 `/// @noinspection unused`, 그 전에는 `/** @noinspection unused */`이다(Inspect Code는 늘 뒤의 꼴로 쓴다). 이미 있는 문서 주석에는 덧붙인다. 애너테이션으로만 되는 두 줄(파라미터, 주석을 붙인 문장)은 목록에서 빠진다. |

## 고친 결함: 이름을 바꾼 열이 있는 결과를 고치면 다른 행이 바뀔 수 있었다

PostgreSQL과 Derby에서(같은 드라이버를 쓰는 CockroachDB도 해당한다) 다른 열에 키의 이름을 붙인 결과를 표에서 고치면, **보고 있던 행이 아니라 다른 행이 바뀔 수 있었다.** 예를 들어 `select shelf_id as id, title from book`의 결과에서 `title`을 고치면 `id`가 `shelf_id`의 값과 같은 책이 바뀌었다. 행을 지울 때도 같았다.

- **0.312.0부터 0.577.0까지의 모든 판에 있다.** 이 판에서 고쳤다.
- 이 드라이버들은 열의 원래 이름 대신 바꾼 이름을 알려 준다. 이제 문장을 읽어 표의 어느 열인지 가리고, 확실하지 않으면 그 결과는 읽기만 할 수 있다.
- 이름을 바꾸지 않은 결과와 표를 바로 연 창은 해당하지 않는다. H2, HSQLDB, DuckDB에서는 전에도 맞는 행이 바뀌었다. 그 밖의 엔진은 이 결함으로 다시 시험하지 않았다.
- 그런 결과를 고친 적이 있으면 해당 표의 값을 확인하는 것이 좋다.

실제 PostgreSQL, Derby, H2, HSQLDB, DuckDB로 확인했다.

## 되지 않는 것

흐리게 두었다.

- **Allow caret placement: After the end of line, Inside tabs.** 편집기의 바탕인 Code OSS에는 줄 끝 뒤나 탭 문자 안에 커서를 둘 자리가 없다. 흉내만 내면 입력, 여러 커서, 실행 취소가 어긋나므로 만들지 않았다.
- **Color scheme for copied fragment.** 복사한 글의 색을 고르는 줄은 그대로다.

## 원본과 다른 것

- 비교 창의 두 편집기, 창 안의 작은 입력 칸은 파일 이름으로 접지 않고 전의 규칙을 따른다.
- 휠로 줄일 수 있는 가장 작은 글자는 6이다. 크기를 알리는 작은 말풍선은 없다. `Increase Font Size`와 `Decrease Font Size`는 전처럼 모든 편집기를 바꾼다.
- Autoreparse delay는 인스펙션에만 쓰인다. Java 컴파일 오류가 나오는 때는 Java 엔진이 스스로 정한다.
- Introduce Variable의 창은 이름, `Declare final`, `Declare 'var' type`만 묻는 간단한 것이다. 식을 함수형 파라미터로 빼는 것은 이 설정과 상관없이 편집기에서 묻는다.
- 빈 문자열 `""`의 바로 앞에서 `Ctrl+Delete`, 바로 뒤에서 `Ctrl+Backspace`를 누르면 따옴표 두 개만 지운다. 원본은 옆의 쉼표나 등호까지 함께 지운다.
- `else`나 `catch` 블록의 Current scope 표시는 첫 블록이 시작한 줄부터다.
- 커서가 위로 올라갈 때, 위에 붙는 줄(sticky lines)은 가장 많을 때의 수로 센다.

## 확인하지 못한 것

- 원본에서 보지 않은 것: 휠로 바꾸는 글자 크기의 단계와 한계, 표시 높이와 지연 시간을 바꾸는 동안의 모습, 이미 문서 주석이 있을 때와 Java 23보다 낮을 때 원본이 쓰는 `@noinspection`의 꼴, `In modal dialogs`일 때의 Introduce 창, 밝은 테마에서 화살표와 세로줄의 색. 아는 대로 만들었다.
- 원본에서 Current scope의 세로줄은 화면에서 보이지 않아, 자리와 색은 프로그램이 알려 준 값을 따랐다.
- 원본의 움직임은 IntelliJ IDEA에서만 보았다. DataGrip은 전에 적어 둔 목록과 기본값이 같은 것만 확인했다.
- 커서, 접기, 스크롤, 휠은 고친 Code OSS 편집기를 브라우저에서 띄워 확인했고, `@noinspection`은 앱에 든 Java 엔진이 읽는 것을 확인했다.

## 설치본 확인

[Windows x64 빌드 53116202415](https://github.com/Fenrindale/Rocketbrain/actions/runs/53116202415)의 격리 설치본과 실제 Java 엔진에서 **28건**을 확인했다. 단어 단위 이동과 지우기, 이름으로 정하는 줄바꿈과 `Soft-Wrap`, 휠로 바꾸는 글자 크기, 캐럿 둘레 블록의 표시, 창으로 여는 Rename, `@noinspection`을 검사했다.

함께 묶어 공개하는 0.578.0부터 0.581.0까지 더하면 **177건**이다. 위의 건수는 모두 이 빌드에서 확인한 것이다.

주 메뉴의 순서, 이름, 단축키와 활성 상태는 0.577.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. 화면에서 도달할 수 없었던 Java의 **Convert Java to Kotlin**은 비활성으로 기록했다.
