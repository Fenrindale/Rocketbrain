# IntelliJ VCS 활성화·Directory Mappings 소스 범위

2026-12-04. `P0-SCREEN-043`은 IntelliJ IDEA 계약이다. 이전 소스 감사에서 DataGrip 전용 Directory Mappings를 이 항목의 근거로 사용한 오류를 제거하고, Java 모드에 별도 경로를 만들었다. [DataGrip 독립 흐름](datagrip-vcs-mapping-candidate-054.json)은 후보로 추적한다.

Java 모드의 VCS/Git 메뉴에서 **Enable Version Control Integration** 대화창을 열고, Settings > Version Control > Directory Mappings에서 Git·None 매핑을 Add/Edit/Remove한다. 설정은 Apply 전 초안으로 보관되어 Cancel하면 적용되지 않는다. 감지된 미등록 루트를 추가하거나 Ignore하고, 무시한 루트를 Unignore할 수 있다. Enable 확인 후에만 새 로컬 Git 저장소를 초기화한다. 일반 매핑 Add는 저장소가 없는 경로를 거절한다. 상태는 프로젝트 작업공간에 저장되며 Rocketbrain Git/Commit 창은 명시적 매핑과 None/Remove를 반영한다. 이전에 매핑을 편집하지 않은 Java 프로젝트는 기존 자동 Git 탐지를 사용하고, DataGrip 경로는 별도로 유지한다.

소스 경로는 [설정·메뉴 화면](../desktop/workbench/rocketbrainTitlebar.ts), [Java 매핑 서비스](../src/vcs/idea-directory-mappings-vscode.js), [Git 창 모델](../src/vcs/git-tool-window-model.js), [확장 등록](../src/extension.js)이다. 로컬·신뢰 프로젝트, Git 확장 유무, 중복·외부·이동된 경로, junction, Git 초기화와 매핑 적용을 집중 검사했다. Workbench 148건, 매핑 서비스 6건, Git 창 5건이 통과했고 추가 실제 Git 경로 검사도 통과했다. 확장 빌드를 통과했다. 원본 IntelliJ와 Rocketbrain **설치본에 같은 입력을 보내 비교한 검사는 아직 0건**이다.

공식 [VCS 활성화](https://www.jetbrains.com/help/idea/2026.3/enabling-version-control.html)와 [Directory Mappings](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-directory-mappings.html)를 기준으로 아직 Alt+Backtick VCS Operations 팝업, Git 외 VCS, 프로젝트 설정 파일 공유 질문, 미등록 루트의 선제 알림, 원본과 같은 화면 배치·메시지·재시작 결과가 남아 있다. 따라서 `P0-SCREEN-043`은 소스 **부분 구현**이며 일곱 관문의 설치본 완료는 0개다. 잠금 해제 뒤 Craft Anything CLI `--clean-room`으로 원본의 위치·팝업·취소·성공 결과를 관찰하고, 동일 프로젝트의 Rocketbrain 설치본에서 재생한다.
