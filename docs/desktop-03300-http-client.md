# Desktop 0.330.0 HTTP Client

Java 모드의 HTTP Client를 원본과 같은 방식으로 다시 만들었다. 전에는 요청을 보내면 따로 만든 화면에 응답이 나왔고 환경은 설정에 적었다. 이제 .http 파일을 편집기에서 쓰고, 환경은 파일에 두고, 응답은 Services 창에서 본다.

## 원본 기록

IntelliJ IDEA 2026.3에서 .http 편집기의 도구 막대, 네 목록, 줄 옆 화살표, 색, 경고, 자동 완성, 환경 추가, 실행 구성의 양식을 적었다. 기록은 `_local/qa-0329/observed.md`에 있다.

격리된 IntelliJ IDEA에는 라이선스가 없어서 요청을 보내 볼 수 없었다. 전송, 응답 화면, 스크립트, Move와 Postman 창은 JetBrains의 공개 도움말과 그 안의 그림을 보고 만들었다. 문구와 예제는 Rocketbrain의 것이다.

## 바뀐 것

| 자리 | 하는 일 |
| --- | --- |
| 편집기 위의 막대 | 요청 추가, 요청 기록, cURL로 복사, 가져오기, 모두 실행, Run with 환경 목록, What's New, Examples가 원본 순서로 있다. |
| 줄 옆 화살표 | 요청과 `run` 줄마다 있다. Ctrl+Shift+F10은 커서가 있는 요청을 보낸다. |
| 환경 | `http-client.env.json`과 `http-client.private.env.json`에서 읽는다. 파일마다 고른 환경을 기억하고, 보낼 때마다 묻게 할 수도 있다. 막대에서 환경, 변수, 인증 설정을 더한다. |
| 변수 | 환경, 전역, 파일, 요청 변수와 `$uuid`, `$timestamp`, `$random.*` 같은 값을 쓴다. JSONPath로 응답의 값을 꺼낸다. |
| 요청 | 이름, `import`, `run`, 파일을 본문으로 넣기, 폼과 multipart, GraphQL, WebSocket, gRPC, Basic과 Digest, OAuth 2.0의 Client Credentials와 Password를 읽는다. |
| 스크립트 | 요청 앞과 응답 뒤의 JavaScript가 따로 뜬 프로세스에서 돈다. `client.test`의 결과는 Tests 탭에 나온다. |
| 응답 | Services 창의 HTTP Request 아래에 선다. Console, Request, Response Handler, Tests 탭이 있고 JSON, XML, HTML에 색과 접기가 있다. 그림은 그림으로 보이고 HTML은 탭에서 미리 본다. |
| WebSocket | 열려 있는 동안 창 아래에서 메시지를 쓰고 Ctrl+Enter로 보낸다. |
| 기록 | 보낸 요청과 응답이 `.idea/httpRequests`에 남는다. 요청은 50개까지다. 쿠키도 여기 남고 다음 요청에 쓰인다. |
| 실행 구성 | Run/Debug Configurations에서 HTTP Request를 만든다. 파일 전체나 요청 하나를 고르고 환경을 정한다. 원본과 같은 형식으로 저장한다. |
| 가져오기 | cURL 명령과 Postman 컬렉션을 .http로 바꾼다. 편집기에 붙여 넣은 cURL 명령도 요청이 되고, 원래 명령은 위에 주석으로 남는다. |
| Alt+Enter | Switch environment, Convert to cURL and copy to clipboard, Move HTTP Requests가 있다. |
| Tools > HTTP Client | 꺼져 있던 여덟 행이 움직인다. |
| 설정 | Tools > HTTP Client의 Custom HTTP methods가 움직인다. |

Services 창에서 찾았던 세 가지도 고쳤다. 임시 구성을 묶어도 실행 결과와 이어지고, 여러 구성을 함께 시작하면 앞의 빌드를 기다렸다가 차례로 돌며, 나무를 숨긴 뒤에도 Ctrl+Shift+T가 듣는다.

## 빠진 것

전에 있던 기능 가운데 원본에 없거나 방식이 다른 것은 없앴다.

- 설정 `rocketbrain.http.environments`와 비밀값 명령. 환경 파일로 옮겨 적어야 한다.
- GraphQL 스키마를 보는 명령.
- 요청을 묶어 돌리던 Workflow. 파일 안의 `run`과 `import`가 그 자리를 맡는다.

## 스스로 정한 것

원본에서 보지 못해서 정한 동작이다.

- 값이 없는 변수가 있거나 앞 스크립트가 실패하면 요청을 보내지 않는다.
- 변수가 목록이면 값마다 요청을 하나씩, 많아도 1,000번 보낸다. 목록이 여럿이면 짧은 쪽에 맞춘다.
- User-Agent는 `Rocketbrain-HTTP-Client`다.
- 파일 전체를 실행하는 구성은 `runType="Run all in file"`로 저장한다. 공개된 파일에서 요청 하나짜리 형식만 찾았다.
- 여러 요청을 보내면 응답 왼쪽에 요청의 목록이 나온다.
- 넘겨진 주소는 `302 -> 주소`로, WebSocket 메시지는 →와 ←로 적는다.
- 비밀 환경의 값은 자동 완성과 설명에서 가린다.
- HTML 미리 보기에서는 페이지의 스크립트를 돌리지 않는다.
- cURL, Postman, Move 창의 배치와 단추 이름.

## 원본과 다른 점

- OAuth 2.0의 Authorization Code, Implicit, Device Authorization은 아직 안 된다.
- 요청을 디버그할 수 없다. Debug 단추는 꺼져 있다.
- 응답을 서로 비교하는 화살표가 없다.
- HTML 미리 보기에 원본의 아래쪽 탭(미리 보기, 글)이 없다.
- 응답 글의 오른쪽 클릭 메뉴가 없다.
- OpenAPI/Swagger Specification…과 Open HTTP Client Help 행은 꺼져 있다.
- Postman 컬렉션의 스크립트는 옮기지 않는다.
- Database 모드에는 HTTP Client가 없다. DataGrip의 New 목록에 HTTP Request가 없기 때문이다.

## 시험

- `test/http-*.test.js`: 파일 읽기, 변수, JSONPath, 환경, 전송, 스크립트, 쿠키와 기록, 인증, WebSocket, gRPC, cURL, Postman, 편집기의 기능.
- `test/desktop-http-toolbar.test.js`, `test/desktop-http-responses.test.js`: 막대와 목록, 화살표, 세 창, 응답 화면.
- `test/desktop-run-configurations.test.js`, `test/run-configuration-*.test.js`, `test/java-run-widget.test.js`: 구성의 양식, 저장, 실행.
- `test/java-build-window.test.js`, `test/desktop-services-window.test.js`: Services 창에서 고친 세 가지.

## 설치본 결과

설치한 0.330.0(커밋 c8303a72)에서 시험용 프로젝트와 이 PC 안의 시험 서버로 확인했다.

- 편집기의 화살표, Ctrl+Shift+F10, 막대의 전체 실행, 실행 구성 위젯, Run/Debug Configurations 창의 Run으로 요청을 보냈다. 응답은 Services 창에 나온다. 파일 전체를 실행하면 요청 목록이 함께 나온다.
- WebSocket 요청으로 메시지를 주고받고 연결을 닫았다.
- 환경 목록에서 환경을 골랐다. <Select Environment Before Run>을 고르면 실행할 때 환경을 묻는다.
- Tools > HTTP Client의 행을 하나씩 눌렀다. 예제 목록과 예제 파일, 기록 파일, cURL 창, Postman 창이 열린다. Variable in Public File과 Auth Configuration은 환경 파일에 글을 넣고, 되돌리면 원래대로 돌아온다.
- 설정의 HTTP Client 페이지와 밝은 테마를 보았다.
- 주 메뉴의 켜진 행은 Java 398개(꺼짐 122), Database 247개(꺼짐 72)다. 839행 가운데 645행, 76.9%다. Add to HTTP Client의 세 행은 요청 파일이 앞에 있을 때만 켜져 이 수에 들어가지 않았다.

이 설치본에서 눌러 보지 않은 것: GraphQL, gRPC, OAuth, 쿠키 끄기, 요청 옮기기, 새 환경 추가. 뒤의 둘은 빌드 전 시험판에서 눌러 보았고, 나머지는 시험으로만 확인했다.

찾은 차이는 다음 판에서 고친다.

- 예제의 POST 요청 하나가 응답을 예제 폴더 안에 저장한다.
- 밝은 테마에서 Show Request 글 뒤에 회색 바탕이 보인다.
- 실행 구성 위젯이 HTTP 요청에도 프로그램의 아이콘을 쓴다.

시험을 한꺼번에 돌렸을 때 5,554개가 통과하고 494개는 조건이 맞지 않아 건너뛰었다. 세 개가 실패했다. 둘은 OpenAPI에서 만든 요청의 옛 글을 기대하던 시험이라 기대값을 고쳤고, Maven 모듈 시험 하나는 따로 돌리면 통과한다.
