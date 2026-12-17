# Desktop 0.331.0 JSON과 XML 도구

Java 모드의 메뉴에서 꺼져 있던 JSON과 XML 행을 만들었다. Evaluate JSONPath와 Messages 창이 새로 생겼다.

## 원본 기록

IntelliJ IDEA 2026.3에서 창의 크기와 항목, 목록, 결과의 모양을 적었다. 기록은 `_local/qa-0331/observed.md`에 있다. 시험 파일은 모두 직접 만든 것이다.

## 바뀐 것

| 자리 | 하는 일 |
| --- | --- |
| Edit > Find > Find by XPath… (Ctrl+Alt+X, F) | 프로젝트, 모듈, 폴더, 범위 안의 XML 파일에서 XPath가 가리키는 자리를 찾는다. Advanced에서는 식을 여러 줄로 쓰고 맞추는 방식을 고른다. 결과는 Find 창에 나오고 Edit Expression으로 식을 고쳐 다시 찾는다. |
| Edit > Find > Evaluate JSONPath Expression… | 오른쪽 위에 Evaluate JSONPath 창이 열린다. 앞에 있는 JSON 파일이나 Snippet 탭에 적은 글에 JSONPath를 돌려 값이나 경로를 본다. 전에 쓴 식의 목록과 네 가지 선택이 있다. |
| Edit > Encode XML/HTML Special Characters | 고른 곳의 글과 속성 값만 바꾼다. 태그와 주석은 그대로 두고, 이름이 있는 글자는 `&eacute;`처럼 이름으로 적는다. |
| Navigate > Navigate in File > Custom Folding… (Ctrl+Alt+Period) | `region` 주석으로 묶은 자리의 목록이 열리고, 고르면 그 줄로 간다. |
| Tools > XML Actions > Validate | XML 문서와 스키마를 검사한다. 잘못된 곳은 아래쪽 Messages 창에 파일별로 나온다. |
| Tools > XML Actions > Generate DTD from XML File | 문서에서 DTD를 만들어 문서 안에 적는다. |
| Tools > XML Actions > Generate XSD Schema from XML File… | 문서에서 XSD를 만든다. 요소를 두는 방식, 값의 종류, 열거의 한도를 고른다. |
| Tools > XML Actions > Generate XML Document from XSD Schema… | 스키마에 맞는 예제 문서를 만든다. |
| Tools > XML Actions > Generate Schema from XML File… | 문서에서 RELAX NG(XML, 줄임 꼴), XSD, DTD를 만든다. |
| View > Tool Windows | Evaluate JSONPath와 Messages는 한 번 쓴 뒤부터 목록에 나온다. |

0.330.0에서 찾은 것도 고쳤다.

- 예제 요청이 저장하는 응답은 프로젝트의 `.idea/httpRequests`에 남는다. 프로젝트가 없으면 스크래치 폴더에 남는다.
- 실행 구성 위젯이 HTTP 요청에 지구 모양 아이콘을 쓴다.
- 밝은 테마의 Show Request 바탕은 그대로 두었다. 원본도 작은 회색 조각으로 그린다.

## 스스로 정한 것

원본에서 보지 못해서 정한 동작이다.

- 격리된 IntelliJ IDEA에서는 XSD 만들기가 모든 파일에서 오류로 끝나 결과를 보지 못했다. 만든 XSD의 모양은 XML Schema 규격을 따라 직접 정했다.
- 문서에 DOCTYPE이 이미 있으면 DTD를 만들지 않고 그 까닭을 알린다.
- 만들 파일이 이미 있으면 바꿀지 묻는다.
- 저장하지 않은 문서는 검사하거나 바꾸기 전에 저장한다.
- 인터넷에 있는 스키마와 DTD는 받아 오지 않는다. 그런 스키마를 가리키는 문서는 문법만 본다.
- 글 안에 홀로 선 `&`는 `&amp;`로 적는다.
- HTML의 스크립트와 스타일 안은 바꾸지 않는다.

## 원본과 다른 점

- Find by XPath의 Edit Context…와 Convert Schema File의 Advanced…는 꺼져 있다.
- 이미 있는 RELAX NG나 DTD를 다른 꼴로 바꾸는 일은 아직 안 된다.
- JSONPath 결과의 수는 JavaScript가 적는 대로 나온다. `1.0`은 `1`이 된다.
- 결과가 없을 때와 식이 틀렸을 때의 문장은 Rocketbrain의 것이다.
- 주 메뉴의 행에는 아이콘이 없다.

## 시험

- `test/markup-engines.test.js`: XML 읽기, XPath, 스키마 만들기, 예제 문서, JSONPath, JDK로 하는 검사.
- `test/markup-vscode.test.js`: 파일을 만들고 검사하는 명령.
- `test/desktop-markup-windows.test.js`: Messages와 Evaluate JSONPath 창, XPath 창, XML Actions의 세 창, Custom Folding 목록, 특수 문자.
- `test/http-service.test.js`: 예제 응답을 저장하는 자리.

## 설치본 결과

설치한 0.331.0(커밋 24286f06)에서 시험용 프로젝트의 JSON, XML, 자바 파일로 확인했다.

- Ctrl+Alt+X를 누르고 F를 누르면 Find by XPath 창이, Ctrl+Alt+.을 누르면 Custom Folding 목록이 열린다.
- Evaluate JSONPath 창에서 경로를 실행해 값과 경로 두 가지 결과를 보았고, 톱니바퀴의 네 가지 선택을 열어 보았다.
- Find by XPath로 모듈 안을 찾았다. 결과는 Find 창에 파일별로 나온다.
- Validate로 맞는 파일과 틀린 파일을 검사했다. 틀린 곳은 Messages 창에 줄과 함께 나온다. 이 창의 오른쪽 클릭 메뉴도 열어 보았다.
- Convert Schema File 창에서 XML 파일을 RELAX NG(짧은 문법)와 DTD로 바꾸었다. 파일이 만들어지고 편집기에 열린다.
- 실행 구성 위젯은 HTTP 요청에 지구본 아이콘을 쓴다. 밝은 테마도 보았다.
- 주 메뉴의 켜진 행은 Java 402개(꺼짐 120), Database 247개(꺼짐 72)다. 841행 가운데 649행, 77.2%다.

이 설치본에서 눌러 보지 않은 것: XSD와 예제 XML 만들기, DTD 넣기, 검사 멈춤 단추, XPath의 디렉터리와 사용자 범위, HTTP 예제의 응답 저장 위치. 앞의 셋은 빌드 전 시험판에서 눌러 보았고, 나머지는 시험으로만 확인했다.

시험을 한꺼번에 돌렸을 때 5,577개가 통과하고 495개는 조건이 맞지 않아 건너뛰었다. 여섯 개가 통과하지 못했다. Git 창 시험 셋은 PC가 바빠 시간을 넘겼고, 압축을 푸는 시험 셋은 다른 tar가 먼저 잡혀서다. 따로 돌리면 모두 통과한다.
