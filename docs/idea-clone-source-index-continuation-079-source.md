# Clone 후 Java 소스 인덱스 상태 전이

2026-12-04 소스 점검. 범위는 `IDEA-WF-VCS-CLONE-001`, `IDEA-WF-MODEL-IMPORT-001` 및 `P0-SCREEN-026/028/029`의 Clone → 프로젝트 열기 → Gradle 모델 실패 → 소스 전용 JDT 인덱스 경로다.

같은 창에서 Clone 후 Java 가져오기가 `{status: 'source-indexed'}`를 반환해도 Clone 전달 계층은 알 수 없는 결과를 가져오기 실패로 바꿨다. 이제 별도 상태로 전달한다. 화면은 이 결과를 **Gradle 가져오기 완료가 아닌** 소스 탐색용 인덱스로 안내해야 한다. 현재 소스 변경은 전달 계층까지이며, Clone 창의 최종 안내·설치본 입력은 별도 확인 대상이다.

새 창으로 넘어간 Clone 가져오기에서는 소스 인덱스 기록을 `source-indexed`로 보관한다. 그 상태에서 Import Project 또는 Review Pending Import Model을 다시 실행하면 이전에는 Gradle 재동기화를 시도하고, 인덱스 활성화로 거절된 후 기록을 일반 `retry-required`로 덮어썼다. 이제 두 명령 모두 소스 인덱스 상태를 그대로 반환하고 재동기화를 시작하지 않는다. 사용자가 `Detach Source Index`를 명시적으로 실행하면 기존 분리 경로가 일반 가져오기 재시도 상태로 전환한다. 저장된 인덱스가 더 이상 없다는 것이 확인되면 대기 기록을 재시도 상태로 되돌린다.

`test/git-clone-vscode.test.js`는 소스 인덱스 결과가 실패로 바뀌지 않고 내부 오류 문구가 노출되지 않는지 검사한다. `test/java-project-import-vscode.test.js`는 활성 인덱스 상태에서 자동 재개·수동 재시도·Import Project·모델 검토가 재동기화하지 않고 같은 상태를 유지한 뒤, 분리 시 재시도 상태로 바뀌는지 검사한다. 저장된 인덱스가 없는 재시작 기록도 별도로 확인했다. 두 파일의 소스 테스트는 53/53 통과했다. Java Projects 테스트를 포함하면 83/83 통과했고 확장 빌드도 통과했다.

이 검증은 모의 VS Code/JDT 서비스를 썼다. 원본 IntelliJ 화면, 실제 Enterprise 복제, 설치본의 동일 입력, 빌드 모델·의존성·실행 성공은 확인하지 않았다. 장시간 Gradle 작업의 미확정 결과와 소스 루트가 없는 JDT 결과 처리도 별도 검토가 필요하다.
