# Desktop 0.388.0: Mark Directory As

Project 창에서 폴더를 오른쪽 클릭했을 때 Mark Directory As 하위 메뉴의 줄이 원본처럼 그 폴더가 모듈에서 무엇인지에 따라 달라진다. 일반 Java 모듈(Maven, Gradle이 아닌 모듈)의 폴더에서는 Sources Root와 Unmark as Sources Root가 실제로 동작한다. 지금까지는 어느 폴더에서나 같은 여섯 줄이 명령 없이 꺼져 있었다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe(모듈 파일 ps-observe.iml에 src는 소스 루트, test는 테스트 소스 루트, resources는 리소스 루트, out은 제외 폴더로 들어 있고, web은 다른 모듈의 루트)에서 Project 창의 폴더를 오른쪽 클릭하고 Mark Directory As에 마우스를 올려 하위 메뉴를 읽었다.

- 아무 역할이 없는 폴더(lib)와 다른 모듈의 루트(web): Sources Root, Test Sources Root, Resources Root, Test Resources Root, Generated Sources Root, Excluded.
- 소스 루트(src): Test Sources Root, Resources Root, Test Resources Root, Generated Sources Root, Excluded, Unmark as Sources Root.
- 테스트 소스 루트(test): Sources Root, Resources Root, Test Resources Root, Generated Sources Root, Excluded, Unmark as Test Sources Root.
- 리소스 루트(resources): Sources Root, Test Sources Root, Test Resources Root, Excluded, Unmark as Resources Root. Generated Sources Root는 없었다.
- 제외 폴더(out)와 그 안의 폴더(out/production): 다섯 루트 줄과 Not Excluded.
- 소스 루트 안의 폴더(src/demo): Excluded 하나.
- 각 줄 앞에는 그 종류의 폴더 아이콘이 있었다.
- lib에서 Sources Root를 눌렀다. 창이나 알림 없이 lib의 폴더 아이콘이 소스 루트 모양으로 바뀌었고, 모듈 파일에 lib가 소스 폴더로 들어갔다. 다시 메뉴를 열자 하위 메뉴가 소스 루트의 줄로 바뀌었고, Unmark as Sources Root를 누르자 원래대로 돌아갔다. 관찰 뒤 모듈 파일을 처음 바이트 그대로 되돌렸다.

## 바뀐 것

- Java 확장이 아는 모듈 정보로 Project 창의 폴더 줄마다 역할을 정한다. 소스, 테스트, 리소스, 테스트 리소스 루트는 그 루트 자체, 제외 폴더는 모듈의 출력 폴더(Maven과 Gradle은 target이나 build 같은 맨 위 폴더)와 그 안, "안쪽"은 루트 안의 폴더, 나머지 모듈 폴더는 역할 없음이다.
- 트리 줄의 종류에 ".mark-<역할>"을 붙이고, 일반 Java 모듈이면 ".marks"를 더 붙인다. 소스 루트 안인지와 프로젝트 맨 위인지를 나타내는 기존 꼬리(".source", ".root")는 그대로 맨 끝에 둔다.
- Mark Directory As 하위 메뉴는 원본에서 본 대로 역할마다 줄을 보이거나 숨긴다. Not Excluded와 Unmark as … 줄을 더했다.
- 일반 Java 모듈에서 역할 없는 폴더의 Sources Root는 그 폴더를 소스 루트로 넣고, 소스 루트의 Unmark as Sources Root는 뺀다. 둘 다 Project Structure의 Apply와 같은 길(Java 엔진의 소스 경로 변경과 다시 읽어 확인)을 지난다. 끝나면 아무것도 묻거나 알리지 않고, 트리가 다시 그려지며 메뉴도 바뀐 역할을 따른다.

## 원본과 다른 점과 내가 정한 것

- 나머지 줄(테스트 소스, 리소스, 테스트 리소스, 생성 소스 루트, Excluded, Not Excluded, 그 밖의 Unmark)은 표시만 하고 꺼 둔다. Java 엔진의 일반 모듈은 소스 경로만 바꿀 수 있어서다.
- Maven과 Gradle 모듈에서는 Sources Root와 Unmark as Sources Root도 꺼 둔다. 그 모듈의 소스 루트는 빌드 파일이 정한다. 원본은 이런 모듈에서도 표시를 바꿀 수 있지만, 우리 앱에서는 다음 빌드 읽기에서 사라질 표시를 만들지 않기로 했다.
- 테스트 리소스 루트의 줄은 원본에서 보지 않았다. 리소스 루트에 맞춰 Sources Root, Test Sources Root, Resources Root, Excluded, Unmark as Test Resources Root로 정했다.
- 생성 소스 루트(Maven의 target/generated-sources 같은)는 원본에서 보지 않았다. 소스 루트로 친다.
- 모듈에 속하지 않은 폴더, Java 모델이 아직 없는 프로젝트, Database 모드의 폴더는 지금처럼 여섯 줄을 꺼진 채 보인다.
- 원본은 일이 실패할 때를 보이지 않았다. 우리 앱은 메뉴를 연 뒤 폴더 역할이 바뀌었거나 Java 엔진이 바꾸지 못하면 오류 알림을 보인다.
- 하위 메뉴 줄의 폴더 아이콘과 Project 창의 루트 폴더 색은 아직 원본과 다르다(아이콘 없음, 폴더 색 그대로).
- 원본의 폴더 메뉴에는 Mark Directory As 근처에 Open Module Settings, Load/Unload Modules…(루트와 모듈 폴더), Add as Library…(JAR가 든 lib)도 있었다. 이번 버전에서는 다루지 않는다.

## 시험

- test/desktop-mark-directory.test.js: 일반 모듈과 Maven 모듈의 폴더 역할(루트의 종류, 제외 폴더와 그 안, 루트 안, 역할 없음, 모듈 밖), Project 창 줄 종류의 역할 꼬리, 역할마다 하위 메뉴의 줄과 켜짐.
- test/java-project-structure.test.js: Sources Root와 Unmark as Sources Root가 Java 엔진의 소스 경로를 바꾸는지, 맞지 않는 줄과 모르는 표시가 아무것도 바꾸지 않는지, Maven 모듈에서는 막히는지.

설치본 확인 전.
