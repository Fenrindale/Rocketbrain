# Enterprise Clone 하위 모듈·계정 인증 소스 범위

2026-12-04. 0.59 분리 소스 후보는 Clone 요청의 `recurseSubmodules`를 기본 `false`로 두고, Repository URL 및 계정 저장소 화면에 같은 선택 항목을 둔다. 선택한 경우에만 Git에 `--recurse-submodules`를 전달한다. 따라서 본 저장소는 접근할 수 있지만 하위 모듈 저장소는 접근할 수 없는 경우, 선택하지 않은 기본 복제는 본 저장소를 열 수 있게 한다. 하위 모듈을 선택한 복제가 실패하면 기존처럼 최종 폴더를 만들지 않고 임시 폴더를 정리한다.

계정 저장소 화면은 `credentialMode: 'account'`를 명시한다. 선택 계정의 토큰이 그 사이 사라졌으면 Git 복제 전에 `authentication-required`를 반환한다. 이 경로에서 다른 Git 자격 증명으로 조용히 전환하지 않는다. Repository URL 화면의 일반 Git 자격 증명 경로는 그대로 사용한다.

소유한 로컬 Git 표본의 접근 불가 하위 모듈, 정상 하위 모듈, 임시 폴더 정리와 토큰 부재 시 Git 실행 0건을 시험했다. `test/git-clone.test.js` 및 `test/git-clone-vscode.test.js`의 집중 시험 **30건**, `test/desktop-workbench.test.js`의 관련 합성 UI 시험 **3건**이 통과했다. 이는 소스·합성 화면 결과다. 원본 IntelliJ의 하위 모듈 기본 동작, 실제 GitHub Enterprise 서버, Rocketbrain 설치본의 클릭·화면은 아직 관찰하지 않았다. 선택 화면의 동일 조건 설치본 수락 **0/315**를 유지한다.
