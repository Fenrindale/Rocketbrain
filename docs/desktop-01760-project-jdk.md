# Desktop 0.176.0 Project JDK 배너, 메뉴 행 인자

0.176.0은 JDK가 없을 때 Java 파일 위에 원본 IntelliJ IDEA의 "Project JDK is not defined" 배너를 띄운다. 그동안 새 프로필에서 저절로 열리던 Java Setup 탭은 더 이상 열리지 않는다. 0.175.0 설치본에서 찾은 결함 세 가지도 고쳤다.

## 원본 기록

2026-12-11에 격리 프로필의 IntelliJ IDEA 2026.3에서 JDK를 지정하지 않은 Maven 표본을 열고, 프로세스 안 관찰 도구로 화면과 구성 요소를 읽었다(research/captures/original-dialogs-20261211, 공개하지 않음).

| 대상 | 원본 |
| --- | --- |
| App.java를 연 편집기 | 편집기 탭 바로 아래, 글자 영역 위에 편집기 폭만 한 경고 배너. 왼쪽에 경고 아이콘과 "Project JDK is not defined", 오른쪽 끝에 링크 "Setup SDK". 배너는 글자를 덮지 않고 글자 영역을 아래로 민다 |
| Setup SDK | 링크 왼쪽 조금 앞, 배너 바로 아래에 목록 팝업. 찾은 JDK 행("20 Oracle OpenJDK 20.0.2", 처음부터 선택됨), 구분선, "Download JDK…", "Add JDK from disk…" |
| Download JDK… | Download JDK 창. Version 목록, Vendor 목록, Location 칸(찾아보기 단추), 내려받을 크기, Download(기본), Cancel. Cancel만 눌렀다 |
| Add JDK from disk… | 운영체제 폴더 고르기 창 "Select Home Directory for JDK". 취소만 눌렀다 |

## 바뀐 점

| 대상 | 0.175.0 | 0.176.0 |
| --- | --- | --- |
| JDK가 없는 Java 프로젝트를 처음 열 때 | Java Setup 웹 탭이 저절로 열림 | 아무 탭도 열리지 않는다. Java 파일을 열면 편집기 위에 "Project JDK is not defined" 배너와 Setup SDK 링크가 보인다 |
| Setup SDK | 없음 | 원본처럼 배너 아래 팝업. 찾은 JDK 행, 구분선, Download JDK…, Add JDK from disk… 순서. 위아래·Home·End·Enter·Escape가 움직인다 |
| JDK 행 | 없음 | 그 JDK를 Java 설정에 저장한다 |
| Add JDK from disk… | 없음 | "Select Home Directory for JDK" 폴더 고르기 창. 고른 폴더가 JDK가 아니면 오류를 알린다 |
| Download JDK… | 없음 | Version, Vendor, Location이 있는 Download JDK 창. Download를 누르면 관리형 JDK와 Java 언어 엔진을 설치한다 |
| JDK는 있고 언어 엔진이 없을 때 | Java Setup 탭이 저절로 열림 | 같은 자리에 "Java language engine is not installed" 배너와 Install 링크 |
| 메뉴 막대 행 | 누른 행의 클릭·키 이벤트가 명령의 첫 인자로 넘어감 | 이벤트는 넘기지 않는다. DataGrip File > Save As…가 Copy 창을 연다 |
| Show in Explorer 드라이브 행, Copy 창 경로 | 드라이브 글자 소문자(d:) | 원본처럼 대문자(D:) |
| Reformat File 창 Cancel·Escape | 포커스가 편집기로 돌아가지 않음 | Run과 같이 편집기로 돌아간다 |

배너는 편집기 안에 겹쳐 그리지 않고 편집기 위에 따로 자리를 잡는다. 편집기는 배너 높이만큼 짧게 배치되므로 스크롤해도 어느 줄도 배너 밑에 가려지지 않는다. Java 모드에서 .java 파일에만 보이고, DataGrip 모드나 다른 파일에는 보이지 않는다. 신뢰하지 않은 작업 영역, Java가 꺼진 설정, 폴더 없는 창에서도 보이지 않는다.

Java Setup 탭은 명령 팔레트의 Java Setup과 Java 엔진 설치 명령으로 계속 열 수 있다.

## 남은 차이

- Setup SDK 목록에는 Rocketbrain의 Java 언어 엔진이 쓸 수 있는 JDK 25 이상만 나온다. 원본은 찾은 JDK를 버전과 상관없이 모두 보인다.
- Download JDK 창의 Version과 Vendor는 바꿀 수 없다. Rocketbrain은 Eclipse Temurin 25를 관리 폴더에 설치하고, Location도 그 폴더로 고정이다. 내려받을 크기 줄은 없다.
- 원본에는 언어 엔진이 따로 없으므로 "Java language engine is not installed" 배너는 원본에 없는 상태다. 같은 자리, 같은 모양으로 Install 링크 하나만 둔다.
- 원본 배너 높이는 37픽셀, Rocketbrain은 32픽셀이다.
