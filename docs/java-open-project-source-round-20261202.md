# Java 프로젝트 열기 소스 연결

IntelliJ IDEA 2026.3의 [프로젝트 열기](https://www.jetbrains.com/help/idea/open-close-and-move-projects.html)와 [프로젝트 가져오기](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html) 안내를 기준으로, Home의 `Open`, 프로젝트 위젯의 `Open Project…`, File의 `Open…`을 같은 Java 열기 명령에 연결했다. DataGrip 모드의 File `Open…`은 기존 Database 프로젝트 열기 명령을 사용한다.

로컬 폴더 또는 Maven·Gradle·Eclipse 빌드 파일을 선택할 수 있다. 빌드 파일이나 Java 소스가 있는 폴더는 기존 모델 검토·창 선택·신뢰·Java 엔진 가져오기 흐름으로 이어진다. 일반 폴더와 하위 프로젝트에만 빌드 파일이 있는 저장소 루트는 창 선택 후 그대로 연다. Java 소스 사전 검색이 크기 제한을 넘는 폴더도 열되, 빌드 파일을 직접 선택해 가져오도록 안내한다. 선택 취소와 창 열기 취소는 가져오기를 시작하지 않는다.

`node --test src/java/project-import.test.js test/java-project-import-vscode.test.js`와 `node --test test/desktop-workbench.test.js`로 명령 및 버튼 배치를 검사했다. 원본 IntelliJ와 Rocketbrain 설치본의 실제 클릭, GitHub Enterprise 대형 프로젝트의 가져오기 결과는 아직 확인하지 않았다. 현재 소스는 IntelliJ의 일반 프로젝트 열기와 상세 가져오기 마법사의 모든 화면·설정을 재현하지 않는다.
