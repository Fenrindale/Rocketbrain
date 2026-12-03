# DataGrip Git 활성화의 프로젝트 상태 경합

0.55 통합 소스에서 DataGrip의 Enable Version Control Integration은 처음에만 작업공간 신뢰와 선택 폴더를 검사했다. 내장 Git 확장 활성화가 지연되는 동안 신뢰를 철회하거나 폴더를 닫아도 이후 `git init`과 Directory Mappings 저장이 진행되는 결함을 메모리 모의 재현으로 확인했다. 실제 Git 저장소나 사용자 프로젝트는 건드리지 않았다.

이 소스 수정은 Git API 대기 전후, `git init` 직전, Git 저장소 열기 전후, 매핑 저장 직전에 현재 모드·신뢰·열린 프로젝트 폴더·디렉터리 존재를 다시 확인한다. 매핑 저장 대기 중 대상 프로젝트가 닫히면 직전 매핑으로 복원하고 오류를 반환한다. `git init`이 이미 시작된 뒤 조건이 바뀌면 생성된 Git 메타데이터를 임의로 삭제하지 않고 매핑을 중단하며 초기화가 시작됐음을 오류에 밝힌다.

`node --test test/datagrip-projects-vscode.test.js`에서 13/13건이 통과했다. 지연된 Git 확장 활성화 중 신뢰 철회·폴더 닫힘·Java 모드 전환, Git 저장소 열기 중 신뢰 철회, 매핑 저장 중 폴더 닫힘을 각각 검사한다. 원본 DataGrip 화면이나 Rocketbrain 설치본의 같은 조건 검증은 하지 않았다. 이 결과는 `P0-SCREEN-043` 또는 DataGrip 독립 VCS 후보의 설치본 수락 관문을 올리지 않는다.
