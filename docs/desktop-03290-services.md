# Desktop 0.329.0 Services 창

Java 모드의 Services 창을 원본과 같은 모양으로 다시 만들었다. 전에는 웹 화면 하나에 실행 목록과 출력이 쌓였다. 이제 왼쪽에 실행 구성의 나무가, 오른쪽에 고른 구성의 콘솔이나 디버거가 선다.

## 원본 기록

IntelliJ IDEA 2026.3에서 빈 창, 추가 목록, 보기 목록, 창 메뉴, 구성 창, 종류와 구성을 고른 모습, 한 번 실행한 모습, 두 묶음 방식, 탭을 적었다. 기록은 `_local/qa-0329/observed.md`, 그림은 `orig-idea/pages-0329`에 있다. 원본에서 Delete…의 질문은 열었다가 닫기만 했다. Remove, Group Configurations의 OK, 구성 창의 OK는 누르지 않았다.

## 바꾼 것

| 자리 | 하는 일 |
| --- | --- |
| 빈 창 | 서비스가 없다는 문장과 Add service 링크(Alt+Insert)가 나온다. |
| + | Run Configuration…이 실행 구성의 종류를 모두 보인다. Ctrl+클릭이나 Space로 여럿을 고를 수 있다. 고른 종류의 실행 구성이 나무에 들어온다. |
| 눈 단추 | Group Services by Type(Ctrl+Alt+T)과 Run Configurations의 묶기, 보이기를 켜고 끈다. |
| 탭 단추 | 고른 행을 이 창의 새 탭으로 연다. 행을 창 제목 줄로 끌어도 된다. 탭이 열린 동안 그 행은 나무에서 빠진다. |
| 나무 | 종류, 상태, 폴더로 묶는다. 실행한 구성은 굵게, 실행 중인 구성은 초록 점으로 보인다. 두 번 클릭하면 실행한다. |
| 오른쪽 | 실행한 구성은 Run 창이나 Debug 창과 같은 콘솔, 프레임, 변수를 보인다. 종류를 고르면 구성마다 보일지 정하는 상자가 나온다. |
| 구성의 메뉴 | Run, Debug, Edit, Copy, Hide, Remove Configuration Type from Services, Open Running Configuration in New Tab, Clear, Group Configurations…, 세 가지 탭 열기, Delete…, Jump to Source가 원본 순서로 있다. 키는 Ctrl+Shift+F10, Shift+F4, Ctrl+D, Delete, F4다. |
| Edit Configuration…, Copy Configuration… | 목록이 없는 Edit Configuration 창이 구성 하나만 연다. |
| 창의 ⋮ 메뉴 | Navigate with Single Click, Always Select Opened Element, Always Select Active Service, Show Services Tree, Double Click to Run Configuration을 켜고 끈다. |
| Configure Services Tool Window | 어느 종류를 Services에서 실행하고 어느 종류를 Run과 Debug에서 실행할지 정한다. 새 프로젝트에 쓸 종류도 따로 정한다. |
| 제목 줄의 과녁 | 편집기에 열린 클래스의 실행 구성을 나무에서 고른다. |

Services에 넣은 종류는 어디서 실행해도 Services에서 돈다. Run 창과 Debug 창은 열리지 않는다. 커버리지 실행은 원본처럼 Cover 창에 남는다.

전에 Services에 있던 Spring Boot Actuator 정보는 Spring Boot 프로그램의 Actuator 탭으로 옮겼다. 주소를 연결하면 빈, 매핑, 환경 키를 보인다. 그 주소에서 듣는 프로세스의 프로그램에만 나온다.

Coverage 창이 좁으면 이름이 사라지던 문제도 고쳤다. 이제 모든 열이 함께 줄어든다.

## 스스로 정한 것

원본에서 보지 못해서 정한 동작이다.

- 처음에는 HTTP Request만 Services에 있다. 원본의 구성 창에 그 종류만 들어 있었고, 공개 도움말도 다른 종류는 처음에 없다고 적는다.
- 종료 코드가 0이 아니고 사용자가 멈춘 것도 아니면 Failed로 묶는다.
- 같은 구성을 나란히 실행하면 실행마다 행이 하나씩 생긴다.
- Remove Configuration Type from Services는 묻지 않고 뺀다. 나무에서 종류에 Delete…를 누르면 원본처럼 묻는다.
- 실행 중인 종류를 Services에서 빼거나 넣으면 프로그램이 새 자리로 옮겨 가고 그 창이 열린다.
- 폴더로 묶은 임시 구성은 저장된 구성이 된다.
- Jump to Source는 클래스나 스크립트, 빌드 파일을 연다. JAR, Compound, Remote JVM Debug에는 갈 곳이 없다.
- 여러 구성을 한꺼번에 지울 때는 한 번만 묻는다.

## 원본과 다른 점

- Docker, Docker Registry, Language Servers는 Rocketbrain에 없어서 행만 있고 꺼져 있다.
- HTTP Request 구성은 아직 만들 수 없다. 다음 판의 HTTP Client에서 들어온다.
- Actuator 탭은 원본의 Spring Boot 화면과 배치가 다르다. 원본의 그 화면은 라이선스가 필요해서 보지 못했다.
- Database 모드의 Services 창은 바뀌지 않았다.

## 시험

- `test/desktop-services-window.test.js`: 추가, 실행과 디버그, 묶기, 종류의 상자, 메뉴와 키, 탭과 끌기, 구성 창, 저장.
- `test/java-spring-services-vscode.test.js`: Actuator 주소와 프로그램을 잇는 규칙, 탭의 단추, 보기의 등록.
- `test/java-run-widget.test.js`, `test/java-context-launch.test.js`, `test/desktop-coverage-window.test.js`: 소스로 가기와 폴더, 실행의 종류, 좁은 표.

## 설치본 결과

설치한 0.329.0(커밋 fd2ce8db)에서 시험용 프로젝트로 확인했다.

- Alt+8로 창을 열고 + 목록에서 Application을 넣었다. 구성을 골라 실행하고, 중단점에서 멈춰 프레임과 변수를 보았다.
- 멈춘 채로 Configure 창에서 종류를 빼면 프로그램이 Debug 창으로 옮겨 가고 그 창이 앞으로 나온다.
- 구성의 메뉴에서 묶기, 복사, 삭제, 숨기기, 새 탭으로 열기를 눌렀다. 종류를 고르면 상자가 있는 목록이 나오고, 거기서 숨긴 구성을 다시 보였다.
- 나무를 숨기고 다시 보이는 것은 메뉴로 된다.
- 폭이 300인 Coverage 창에서도 이름이 보인다.
- 주 메뉴의 켜진 행은 Java 394개(꺼짐 128), Database 247개(꺼짐 72)다. 841행 가운데 641행, 76.2%다. 실행한 프로그램이 있어 Run 메뉴의 행이 둘 늘었다.

찾은 차이는 다음 판에서 고친다.

- 임시 구성을 묶으면 실행 결과와 이어지지 않아 Not Started로 돌아간다.
- 여러 구성을 함께 시작하면 두 번째는 빌드가 돌고 있다는 오류로 멈춘다.
- 나무를 숨긴 뒤에는 Ctrl+Shift+T가 듣지 않는다.

시험을 한꺼번에 돌렸을 때 5,517개가 통과하고 495개는 조건이 맞지 않아 건너뛰었다. Git 창 시험 하나는 시간이 넘어 실패했다.
