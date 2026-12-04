# Clone 하위 모듈 선택 소스 범위

2026-12-05. [Enterprise 가져오기 감사](enterprise-import-static-audit-090.md)에서 재현한 접근 불가 하위 모듈 사례에 따라 Clone 창의 직접 URL과 계정 저장소 목록 모두에 **Clone submodules** 체크박스를 연결했다. 기본값은 기존과 같은 선택 상태다. 선택을 끄면 `recurseSubmodules: false`가 `rocketbrain.cloneRepository` 요청으로 전달되어 부모 저장소를 복제한다.

[Workbench 요청 시험](../test/desktop-workbench.test.js)은 기본 선택과 명시적 선택 해제를 URL·Enterprise 계정 경로에서 확인했다. [Git 복제 시험](../test/git-clone.test.js)은 접근 불가한 합성 하위 모듈에서 기본 요청의 실패·임시 폴더 정리와 선택 해제 요청의 부모 저장소 성공을 확인한다. 두 시험 파일과 확장 빌드가 통과했다.

이 변경은 소스와 로컬 합성 저장소의 검증이다. 원본 IntelliJ의 해당 선택지 위치·기본 동작, Rocketbrain 설치본 클릭, 사용자의 Enterprise 가져오기 실패 원인은 아직 확인하지 않았다. 하위 모듈을 제외한 복제는 그 안의 파일과 코드 탐색을 제공하지 않는다.
