# Desktop 0.177.0 IntelliJ IDEA F5 Copy Class, Copy

0.177.0은 IntelliJ IDEA 모드에서 F5를 원본처럼 연다. Java 클래스 파일은 Copy Class 창을, 다른 파일은 DataGrip 모드와 같은 Copy 창을 연다.

## 원본 기록

2026-12-11에 격리 프로필의 IntelliJ IDEA 2026.3에서 Maven 표본을 열고 F5를 눌러 열린 창을 읽었다(research/captures/original-dialogs-20261211, 공개하지 않음).

| 대상 | 원본 |
| --- | --- |
| App.java(클래스 demo.App)에서 F5 | Copy Class 창. "Copy class demo.App" 줄, New name(App 전체 선택, 포커스), Destination package(직접 입력하는 목록 demo와 ... 단추, Shift+Enter), 아래 줄 왼쪽에 ?와 Open in editor(켜짐), 오른쪽에 OK(기본), Cancel |
| pom.xml에서 F5 | Copy 창. "Copy file <경로>" 줄, New name(확장자 앞까지 선택), To directory(목록과 ... 단추, 경로 완성 안내), 아래 줄에 ?, Open in editor, OK, Cancel |
| Refactor 메뉴 | Copy Class… F5 |

## 바뀐 점

| 대상 | 0.176.0 | 0.177.0 |
| --- | --- | --- |
| IntelliJ IDEA 모드 F5 (편집기) | 반응 없음 | Java 클래스는 Copy Class 창, 다른 파일은 Copy 창 |
| IntelliJ IDEA 모드 F5 (Project 도구 창) | 반응 없음 | 고른 파일에 대해 같은 창 |
| Refactor > Copy Class…, 편집기와 Project 우클릭 메뉴의 Copy Class… | 비활성 | 같은 창을 연다 |
| Copy Class의 OK | 없음 | 고른 패키지 폴더에 새 이름의 .java 파일을 만들고, 클래스 이름과 클래스 안에서 그 이름을 쓴 곳을 새 이름으로, package 선언을 새 패키지로 바꾼다. 주석과 문자열은 그대로 둔다. 같은 이름의 파일이 있으면 오류를 알리고 창을 다시 연다 |
| Copy 창, Copy Class 창의 아래 줄 | Open in editor가 입력 칸 아래 줄에 있고 ? 단추 없음(DataGrip Copy 창) | 원본처럼 ?, Open in editor, OK, Cancel이 한 줄 |

Destination package는 직접 입력할 수 있고, 펼치면 소스 루트 아래 패키지가 나온다. 없는 패키지를 적으면 폴더를 만든다.

## 0.176.0 설치본에서 찾은 결함 수정

| 결함 | 0.177.0 |
| --- | --- |
| DataGrip File > Save As…가 Code OSS의 Save As 창을 엶 | 메뉴 막대가 행을 만들 때 같은 제목의 Code OSS 행보다 기록된 Rocketbrain 명령을 먼저 쓴다. Save As…가 Copy 창을 연다 |
| Download JDK 창 Location의 소문자 드라이브 글자 | 대문자(D:)로 보인다 |
| Setup SDK 팝업, Download JDK 창을 닫은 뒤 포커스 | 무엇을 골랐든 편집기로 돌아간다 |
| PATH에서 Git for Windows의 tar가 앞설 때 엔진 설치 실패 | Windows의 tar.exe를 직접 써서 PATH와 상관없이 압축을 푼다 |

## 남은 차이

- Destination package 옆의 ... 단추(패키지 고르기 창)가 없다.
- 다른 패키지로 복사할 때 원래 패키지의 클래스를 쓰는 곳에 import를 더하지 않는다. 원본은 참조를 고친다.
- 폴더(패키지)의 F5는 아직 없다.
- ? 단추는 도움말이 없어 비활성이다.

## 설치본 결과

2026-12-11에 CI 빌드(실행 48632395303, 커밋 343777fc)로 만든 0.177.0 설치 파일을 격리 폴더에 설치하고(제품 0.177.0, 확장 0.305.36), 새 프로필 두 개(Java 표본, DataGrip 표본)를 숨은 창에서 CDP 키·마우스 입력으로 확인했다.

| 확인 | 결과 |
| --- | --- |
| App.java 편집기에서 F5 | Copy Class 창. "Copy class demo.App", New name은 App 전체 선택, Destination package는 demo(목록에 demo), 아래 줄 ?(비활성), Open in editor(켜짐), OK, Cancel |
| New name을 AppCopy177로 바꾸고 OK | src/main/java/demo/AppCopy177.java가 생기고 `public class AppCopy177`로 바뀐 채 새 탭에 열렸다(확인 뒤 지움) |
| Refactor > Copy Class… | 같은 창이 "Copy class demo.AppCopy177"로 열렸다. Cancel로 닫음 |
| Project 도구 창에서 pom.xml을 누르고 F5 | Copy 창. New name pom.xml(pom 선택), To directory 목록, 아래 줄 ?, Open in editor, OK, Cancel. Cancel 뒤 포커스는 Project로 돌아갔다 |
| DataGrip File > Save As… | Copy 창이 열렸다. Code OSS의 Save As 창은 열리지 않았다 |
| Setup SDK 팝업 Escape | 포커스가 편집기로 돌아갔다 |
| Download JDK 창 | Location이 D:\…로 보였다. Cancel 뒤 포커스가 편집기로 돌아갔다 |

설치본에서 찾은 결함(0.178.0에서 고친다):

- Copy Class, Copy 창의 입력 칸에서 Enter를 눌러도 OK가 눌리지 않는다. 원본은 Enter가 OK다. 입력 칸이 두 개 이상인 Rocketbrain 창 모두 같았다.
- 메뉴(Refactor > Copy Class…, File > Save As…)로 연 창을 Cancel로 닫으면 포커스가 편집기로 돌아가지 않는다.
