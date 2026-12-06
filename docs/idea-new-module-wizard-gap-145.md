# Project 창의 New Module 경로: 0.145 소스 감사

2026-12-06. 잠금 해제 완료 통지 전의 읽기 전용 조사다. IntelliJ IDEA 2026.3과 Rocketbrain 설치본에는 새 입력을 보내지 않았다.

[IntelliJ IDEA 공식 Modules 문서](https://www.jetbrains.com/help/idea/2026.3/creating-and-managing-modules.html)는 Project 창의 최상위 디렉터리를 선택해 `Alt+Insert → Module`로 New Module 마법사를 열고, 언어·이름·IntelliJ/Maven/Gradle 빌드 시스템·Gradle DSL·JDK를 고른 뒤 생성하는 경로를 설명한다. 기존 `.iml`이나 소스 폴더를 **현재 프로젝트에 붙이는** 경로도 File → New → Module from Existing Sources로 별도 명시한다. 이는 새 프로젝트를 다른 창에서 여는 동작과 다르다.

현재 Rocketbrain의 [`newActions`](../src/project-window-vscode.js)는 디렉터리에서 File·Directory와 소스 루트의 Package·Java File from Template만 반환한다. 최상위 프로젝트 항목에 Module이 없고 [`newItem`](../src/project-window-vscode.js)은 Module 마법사 명령을 호출하지 않는다. File → New에는 [`New Project`](../desktop/workbench/rocketbrainTitlebar.ts)가 있으나 [`new-project-core`](../src/java/new-project-core.js)는 새 최상위 프로젝트 폴더를 만들며, 현재 프로젝트의 모듈 그래프나 부모 Maven/Gradle 파일을 변경하지 않는다. [`ProjectTree`](../src/project-tree.js)의 Packages → Modules 투영은 기존 작업공간 폴더를 표시할 뿐 새 모듈을 생성하지 않는다. 기존 소스 가져오기에서 `.iml`을 **생성**할 수 있어도, 선택한 `.iml`을 현 프로젝트에 붙이는 File → New 명령과는 연결되지 않았다.

따라서 `P0-SCREEN-001`의 New Module 결과와 기존 소스 모듈 가져오기는 구현·설치본 수락 모두 미완료다. 기존 New Project 명령을 Module로 이름만 바꾸거나 디렉터리만 만드는 것은 JDT와 빌드 모델의 모듈을 추가하지 않으므로 구현으로 기록하지 않는다.

잠금 해제 후 원본의 최상위 Project 항목과 하위 디렉터리에서 New 메뉴, Module 마법사의 각 화면·기본값·선택·취소·오류를 Craft Anything CLI로 관찰한다. 같은 부모 Maven/Gradle 프로젝트에 모듈 하나를 생성해 파일, 부모 빌드 선언, Project/Packages 트리, Project Structure의 모듈, JDT 선언 이동과 재시작 결과를 비교한다. 그 결과에 맞춰 **부모 빌드 파일과 자식 모델의 사전 검토·원자적 반영·실패 복구**를 구현하고, IntelliJ 빌더와 외부 모델을 각각 구분한다. 이 관문의 원본·Rocketbrain 동일 입력 수락은 0건이다.

2026-12-06 보완: 정적 Maven/Gradle 부모에서 New Module의 파일·빌드 모델 백엔드를 만들고 Project 루트의 기존 `Alt+Insert`/우클릭 New 경로에 연결했다. 현재 UI는 이름 입력·변경 미리보기 확인으로 구성하며 Java 재동기화 후 실제 자식 관찰을 확인한다. 원본 마법사의 단계·기본값·JDK 선택, 설치본 조작, 원본 대비 동일 입력 수락은 여전히 미검증이다.
