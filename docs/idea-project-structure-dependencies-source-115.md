# Project Structure > Modules > Dependencies 소스 수정

2026-12-05. P0-SCREEN-023의 소스 범위 점검. 원본·설치본 동일 입력 수락 결과가 아니다.

## 요구와 확인된 빈 흐름

[IntelliJ IDEA 2026.3 공식 Module dependencies 문서](https://www.jetbrains.com/help/idea/working-with-module-dependencies.html)는 `File > Project Structure > Modules > Dependencies`에 모듈의 의존성 목록과 순서, scope를 표시한다. Maven·Gradle 프로젝트의 의존성 변경은 빌드 파일에서 하도록 안내한다.

0.114 소스의 이 탭은 `project.libraries.length`만 표시하고 목록을 버렸다. 반면 `src/java/workbench-model.js`는 JDT의 런타임 classpath와 modulepath를 수집하고, `src/java/project-structure-vscode.js`는 각 이름·경로·종류를 대화창 모델로 전달한다. 사용자가 탭을 눌러도 이미 관찰된 항목을 확인할 수 없었다.

## 0.115 소스 변경과 경계

- 모듈 Dependencies 탭에 JDT가 보고한 항목을 모델 순서대로 표시한다. 항목을 누르면 이름·경로·classpath/modulepath 종류가 상세 영역에 나온다.
- 다른 모듈을 선택하면 이전 선택 항목을 해제한다. 항목이 없으면 빈 모델 상태를 표시한다.
- JDT의 이 런타임 모델은 compile/test/runtime 등의 선언된 scope와 export 여부를 제공하지 않는다. 해당 값을 추정하거나 편집 컨트롤을 만들지 않았다. Maven·Gradle 변경은 빌드 파일에서 수행한다.

`test/desktop-workbench.test.js`에서 Project Structure 명령, Modules > Dependencies 선택, 항목 클릭, 상세값, 모듈 전환 시 선택 초기화를 확인했다. 별도 기존 테스트가 File 메뉴의 해당 명령 등록을 확인한다. Java Project Structure 소스 테스트와 빌드도 통과했다. Windows 잠금 상태에서 원본·설치본 화면 입력은 수행하지 않았고 P0-SCREEN-023의 설치본 수락 게이트는 승격하지 않았다.
