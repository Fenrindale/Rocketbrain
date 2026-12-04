# IntelliJ Method Hierarchy 구현 경계

2026-12-05. 이 기록은 저장된 Craft Anything 관찰, IntelliJ 공식 설명과 Rocketbrain 0.83 소스만 대조했다. 원본 또는 설치본에 새 입력을 보내지 않았다.

## 확인된 동작

[IntelliJ IDEA 공식 Source code hierarchy](https://www.jetbrains.com/help/idea/viewing-structure-and-hierarchy-of-the-source-code.html?keymap=primary_default_for_windows)에 따르면 메서드 선언의 편집기 커서 또는 Project 도구창에서 선택한 메서드로 **Navigate > Method Hierarchy** 혹은 **Ctrl+Shift+H**를 연다. 계층은 해당 메서드를 재정의하는 하위 타입과, 선택한 메서드가 재정의하는 상위 타입/인터페이스를 보인다. 메서드를 직접 정의한 타입, 상위 타입에서만 정의된 타입, 구현이 필요한 타입을 구별한다. 결과는 Hierarchy 도구창의 트리이며 Pin Tab, Refresh, 정렬, 소스 이동과 내보내기 등이 있다.

[Craft CLI 관찰 범위](craft-cli-observation-20261202.md), [저장된 원본 UI 경계](saved-ui-observation-boundary-081.md), `docs/*observation*.md`와 보존된 `research/captures` 파일명 검색에는 이 키의 원본 입력·도구창 캡처·동일 조건 설치본 결과가 없다. 따라서 공식 설명의 기능 계약은 확인했지만, 실제 도구창 위치와 팝업/상태 전이는 아직 원본 관찰로 확정되지 않았다.

## 0.83 소스에서 재사용할 수 있는 것

- `src/java/index.js`의 `java.navigationLocations('implementation')`는 JDT LS `textDocument/implementation`을, `java.navigationLocations('super')`는 `java/findLinks`의 `superImplementation`을 호출한다. `test/java-symbol-navigation.test.js`는 실제 JDT에서 오버로드를 분리한 구현 위치와 가장 가까운 상위 메서드를 검증하도록 작성되어 있다. 실행은 JDK/JDT 설정이 없는 환경에서 건너뛴다.
- `src/java/navigation-vscode.js`의 `inspectHierarchy`는 Call/Type 계층용이며 `vscode.prepareCallHierarchy` 또는 `vscode.prepareTypeHierarchy`에서 시작한다. `rocketbrain.java.callHierarchy`와 `rocketbrain.java.typeHierarchy`는 Quick Pick을 거쳐 VS Code의 확장형 계층 화면을 열 수 있다. 이것은 IntelliJ의 **Method Hierarchy** 데이터나 Hierarchy 도구창이 아니다.
- `desktop/keyboard-defaults.cjs`에 Ctrl+H(Type)와 Ctrl+Alt+H(Call)는 있으나 Ctrl+Shift+H는 없다. `package.json`의 Navigate 메뉴와 Java 편집기 문맥 메뉴에도 Method Hierarchy 명령이 없다.

## 구현 판정

**메서드 재정의 위치의 제한된 탐색은 가능하지만, 현재 자료만으로 Method Hierarchy를 완성했다고 표시할 수 없다.** JDT의 상위 메서드·구현 위치는 관계의 일부를 제공한다. 공식 트리에 필요한 모든 하위 타입, 상속만 받은 타입, 구현이 필요한 구체 타입의 상태와 라이브러리/모듈 범위를 한 번에 제공하는 Method Hierarchy 모델은 현재 없다. 메서드 이름이나 매개변수 문자열을 비교해 타입 계층에 붙이면 오버로드·제네릭 치환·브리지 메서드에서 잘못된 결과가 생길 수 있다. 화면 역시 Quick Pick만으로는 트리·Pin·Refresh·범위·소스 이동 흐름을 충족하지 않는다. 이번 회차는 Ctrl+Shift+H를 유사하지만 다른 동작에 연결하지 않는다.

## 최소 구현 경로와 검증 관문

1. **원본 화면 계약:** 잠금 해제 통지 후 독립 Java 시험 프로젝트의 선언 메서드에서 Craft CLI로 Ctrl+Shift+H 전후 화면을 기록한다. Project 도구창 메서드 선택에서도 반복해 위치, 트리 방향, 상속 상태 표식, 툴바, Pin/Refresh/닫기와 소스 이동을 기록한다.
2. **의미 모델:** JDT가 귀속한 선언 위치를 시작점으로 상위/하위 타입 계층을 제한 깊이로 순회한다. 각 후보 타입에서 `java/findLinks`, `textDocument/implementation`, `textDocument/documentSymbol`을 조합하되, 이름만 같은 메서드는 추가하지 않는다. 직접 정의·상속·구현 필요 여부를 확정할 수 없는 노드는 명시적으로 미확정으로 남기고 무조건적인 완료 표시는 하지 않는다. 프로젝트 재가져오기, Java 문서 변경, 서버 재시작 시 결과를 무효화한다.
3. **화면:** 독립 Hierarchy 도구창에 메서드 계층 트리와 상위/하위 전환, 범위, Pin, Refresh, 정렬, 소스 이동을 배치한다. 현재 Navigate 메뉴·편집기·Project 트리의 동일 명령과 Ctrl+Shift+H를 이 화면에 연결한다.
4. **시험:** 실제 JDT와 작은 Java 프로젝트에서 인터페이스→추상/구체 클래스, 재정의 없는 상속, 구현 필요, 오버로드, 제네릭, 다중 모듈 및 라이브러리를 비교한다. 원본과 설치본의 같은 파일·커서·프로젝트 상태에서 입력/화면/결과를 나란히 확인한 뒤에만 완료 판정한다.

현재 검증 상태: 공식 문서 **확인**, 저장 Craft Method Hierarchy 관찰 **없음**, 기존 JDT 개별 관계 시험 **코드 존재**, 새 기능 구현 **없음**, 원본·설치본 동일 조건 **0쌍**.
