# Desktop 0.231.0 Settings > Editor > General > Smart Keys 페이지

0.231.0에서는 Settings > Editor > General > Smart Keys 페이지를 DataGrip과 IntelliJ IDEA 원본의 줄대로 바꿨다. 이전에는 Database 모드에만 세 줄과 Rocketbrain 안내문이 있었고, Java 모드에는 이 페이지가 없었다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3의 Settings에서 Smart Keys를 열어 화면과 구성요소를 기록했다(`orig-dg/settings-smart-keys-0230.png`, `orig-idea/settings-smart-keys-0230.png`, `-2-0230.png`와 각 `.json`). DataGrip에서는 두 목록을 키보드로 열어 선택지를 기록하고 바로 닫았다(`combo1-popup`, `combo2-popup`). 원본 설정은 바꾸지 않았다.

- 맨 위 열 줄: Home moves caret to first non-whitespace character(켬), End on blank line moves caret to indent position(켬), Insert paired brackets (), [], {}, <>(켬), Insert pair quote(켬), Reformat block on typing '}'(켬), Use "CamelHumps" words(끔), Honor "CamelHumps" words settings when selecting on double click(켬), Surround selection on typing quote or brace(켬), Add multiple carets on double Ctrl with arrow keys(켬), Jump outside closing bracket/quote with Tab when typing(켬).
- Enter 묶음: Smart indent, Insert pair '}', Close block comment(모두 켬). IDEA는 Insert documentation comment stub(켬)이 더 있다.
- 묶음 밖 왼쪽 끝으로 돌아와: Unindent on Backspace: [To proper indent position](Disabled, To proper indent position, To nearest indent position), Reformat on paste: [Indent each line](None, Indent block, Indent each line, Reformat block), Reformat again to remove custom line breaks(끔).
- IDEA만: JavaDoc 묶음(Automatically insert closing tag in JavaDoc 켬), Kotlin 묶음(Convert pasted Java code to Kotlin 켬, Don't show Java to Kotlin conversion dialog on paste 끔, Auto add 'val' keyword to data/value class constructor parameters 켬).

## 바꾼 것

- 두 모드에 이 페이지가 있고, 줄 순서와 이름, 묶음이 원본과 같다. IDEA에만 있는 줄은 Java 모드에서만 보인다.
- 동작하는 줄은 이전과 같은 세 줄이다: Insert paired brackets(`editor.autoClosingBrackets`), Insert pair quote(`editor.autoClosingQuotes`), Surround selection on typing quote or brace(`editor.autoSurround`). 나머지는 원본 값으로 비활성이다.
- 제목 있는 묶음 뒤에 묶음 없는 줄이 오면 Settings 대화상자가 묶음 끝 표시를 넣고, 그 줄은 원본처럼 왼쪽 끝에 붙는다. 다음 묶음 제목 뒤 줄은 다시 들여 쓴다. 지금 카탈로그에서 이 경우는 Smart Keys뿐이다.

## 시험

- `test/desktop-workbench-settings-form.test.js`: DataGrip 모드의 줄 순서, 묶음 제목과 묶음 끝 자리, 고정 줄 값, 두 목록 선택지와 값. Java 모드의 Enter 묶음 넷째 줄, JavaDoc과 Kotlin 묶음.
- `test/desktop-workbench.test.js`: 기존 Smart Keys 시험을 원본 이름(Insert paired brackets (), [], {}, <>)으로 고쳤고, Java 모드 Editor > General에 Smart Keys가 있음을 확인한다.
- `test/desktop-settings-catalog.test.js`: Java 모드 페이지 순서에 Smart Keys가 Editor Tabs 다음에 온다.

## 남은 차이

- 꺾쇠 괄호는 SQL과 Java 언어 설정에 짝이 없어 자동으로 닫히지 않는다.
- Home, End, CamelHumps, 두 번 Ctrl 다중 캐럿, Tab으로 괄호 밖 이동, Enter 묶음, 붙여 넣기 재정렬, JavaDoc, Kotlin 줄은 Rocketbrain 동작과 이어지지 않아 비활성이다.

## 설치본 결과

빌드 48947566298(커밋 f01e3bf2)의 설치 파일을 격리 폴더에 깔아 확인했다. 설치 파일 SHA-256은 06c6435d6314b535e739d27f7cd491377b9ec98a8694d2bfd605db77e0d47313이다.

- Java 모드 Editor > General > Smart Keys: 위 열 줄, Enter 묶음 네 줄, Unindent on Backspace, Reformat on paste, Reformat again, JavaDoc, Kotlin 묶음이 IntelliJ IDEA 원본 순서다. Enter 묶음 뒤 세 줄은 원본처럼 왼쪽 끝에서 시작한다.
- Insert paired brackets (), [], {}, <>를 끄고 Apply하자 settings.json에 `"editor.autoClosingBrackets": "never"`가 들어갔다. 다시 켜고 OK를 누르자 `"languageDefined"`가 되었다.
- Database 모드: Enter 묶음은 Smart indent, Insert pair '}', Close block comment 세 줄이고 JavaDoc, Kotlin 묶음이 없다. DataGrip 원본과 같다.
