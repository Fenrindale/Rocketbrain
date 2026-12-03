# 중첩 빌드 프로젝트 가져오기: 0.43 소스 범위

기준은 `IDEA-WF-VCS-CLONE-001`과 `P0-SCREEN-029`다. 원본 IntelliJ에서는 Clone Repository의 URL·GitHub Enterprise 탭까지만 직접 관찰했다. 복제 후 중첩 모델 선택 화면과 동기화 결과는 아직 원본에서 확인하지 못했다. 이 문서는 Rocketbrain 소스의 변경 범위만 기록한다.

저장소 루트에 빌드 모델이 없고 하위 폴더에 Maven `pom.xml` 또는 Gradle `build.gradle`/`build.gradle.kts`가 있으면 후보 목록을 표시한다. 선택한 빌드 파일을 기존 가져오기 검토·신뢰·취소 흐름에 전달한다. 저장소 루트를 작업공간으로 열되, Java 동기화에는 선택한 하위 프로젝트의 모델과 검증된 빌드 파일만 사용한다. 다른 창에서 계속될 때 저장소 루트에 묶인 대기 기록을 남기므로 Java Projects에 진행·설정 필요·재시도 상태가 표시된다. 검토 중 후보 또는 빌드 파일이 바뀌면 가져오기를 중단하고 대기 기록을 지운다.

후보 탐색은 깊이 8, 디렉터리 항목 20,000개, 후보 512개로 제한한다. 심볼릭 링크와 `.git`, `target`, `build`, `node_modules` 등 생성물 폴더는 따라가지 않는다. 제한에 도달하면 목록이 불완전함을 표시하고 저장소만 열 수 있다. 동적 Gradle 모델, 깊거나 큰 모노레포의 전체 자동 발견, 복수 후보의 원본 화면 배치와 원본의 복제 후 수명은 이 변경으로 검증되지 않는다.

`src/java/project-import.test.js`의 새 검사는 저장소 루트 유지와 하위 Maven 재개, 선택한 Gradle만 동기화, 취소, 목록 변경, 대기 중 빌드 파일 변경을 다룬다. `test/git-clone-vscode.test.js`의 Clone 전달 검사와 `test/java-workbench.test.js`의 Java Projects 재시도 표시 검사도 통과했다. 실제 GitHub Enterprise 복제→신뢰→모델→JDK→동기화→Ctrl+클릭의 단일 설치본 수명은 아직 확인하지 않았다.
