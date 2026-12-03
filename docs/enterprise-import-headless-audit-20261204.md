# Enterprise Clone·프로젝트 열기 소스 감사 — 2026-12-04

Desktop 0.63.0 소스에서 IntelliJ 모드의 Home `Clone Repository`, File > New > Project from Version Control, Git > Clone, VCS > Get from Version Control이 중앙 Clone 창을 여는지 추적했다. GitHub Enterprise 계정 경로는 서버·토큰을 검증하고 SecretStorage에 선택적으로 저장한 뒤 접근 가능한 저장소를 조회한다. 직접 URL 경로는 설치된 Git 자격 증명 관리자나 SSH를 사용한다. 두 경로는 인증 수단을 섞지 않는다.

Clone은 새 임시 폴더에서 실행한 뒤 성공한 경우에만 선택한 최종 폴더로 옮긴다. 기본적으로 하위 모듈도 복제한다. 실패하면 분류된 오류를 창에 표시하고 임시 폴더를 정리한다. Clone 후 IntelliJ 모드는 신뢰 또는 Safe Mode와 창 선택을 거쳐 `rocketbrain.java.openProject`로 넘긴다. 루트·중첩 Maven/Gradle 모델은 검토하고, 새 창에서는 승인된 선택을 저장해 가져오기를 재개한다. 큰 일반 저장소 루트에서 모델을 찾지 못하면 폴더만 열고 Java 가져오기가 끝났다고 표시하지 않는다.

검사: `node --test test/git-clone-vscode.test.js test/git-clone.test.js` 30/30 통과, `node --test src/java/project-import.test.js test/java-project-import-vscode.test.js` 73/73 통과. 테스트는 로컬 저장소와 모의 계정 API, 프로젝트 모델 표본이다. 현 사용자 환경의 Enterprise 인증·복제 오류, 원본 IntelliJ 및 Rocketbrain 설치본의 같은 입력, 대형 프로젝트의 JDT 완료와 Ctrl+클릭은 재현하지 않았다. 소스 감사만으로 사용자가 보고한 실패의 원인을 특정하거나 해결로 판정할 수 없다.

다음 설치본 검사는 같은 Enterprise 프로젝트에서 계정 탭과 직접 URL 경로를 구분해 원본·Rocketbrain의 서버 인증, 저장소 선택, 대상·하위 모듈, Clone 오류, 열기·신뢰·모델, Java Projects와 선언 이동을 순서대로 기록한다. 사설 주소·토큰·원시 프로젝트 화면은 공개 원장에 넣지 않는다.
