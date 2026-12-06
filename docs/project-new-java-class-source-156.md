# Project New > Java Class 소스 연결

2026-12-06. [IntelliJ IDEA 공식 Add items to your project](https://www.jetbrains.com/help/idea/2026.3/add-items-to-project.html)는 Project 도구창의 소스·테스트 디렉터리에서 `Alt+Insert` 또는 우클릭 `New > Java Class`를 열고 클래스명을 입력하는 흐름과 완전한 클래스명으로 패키지를 함께 만드는 흐름을 설명한다. 이전 Rocketbrain Project New 메뉴에는 `Java File from Template`만 있어 소스 루트·템플릿·이름·패키지를 다시 선택해야 했다.

현재 소스는 선택한 Java 소스·테스트 디렉터리의 New 목록에 `Java Class`를 직접 표시한다. 이 항목은 선택 경로를 유지한 채 기본 또는 사용자 지정 `Java class` 템플릿을 사용하고 클래스명 입력 한 번으로 파일을 생성한다. `org.example.Greeter`처럼 완전한 이름을 입력하면 지정 패키지를 소스 루트 아래에 만든다. 단순 이름은 선택한 디렉터리의 패키지에 만든다. 취소·기존 파일 중복·신뢰하지 않는 작업공간은 기존 생성 보호를 따른다.

`test/project-window.test.js`와 `test/java-utilities.test.js`의 집중 소스 시험은 **45 통과·1 조건부 건너뜀**이다. 이는 메뉴 요청과 파일 생성의 소스 검증이다. 원본 IntelliJ와 Rocketbrain 설치본에서 메뉴 위치, 입력 팝업의 모양·포커스, 오류·취소·결과를 같은 조건으로 누른 기록은 아직 없다. P0-SCREEN-001의 설치본 수락 수는 바꾸지 않는다.
